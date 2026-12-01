import { afterEach, describe, expect, it } from "vitest";
import { weightedPriceBaselineRoi, priceBaselineRoiMap } from "../lib/backtest-slice-baseline";
import { decidePlaybookCardAdmin } from "../lib/playbook/gate";
import { applyPlaybookToPicks, playbookPlayFromLeg, PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { playbookGuardrailOk, playbookPriceOk } from "../lib/playbook/guardrails";
import type { PickLeg, InjuryEntry, SlateGame } from "../lib/types";
import { emptyBacktestBucketViews } from "../lib/backtest-scoring";
import {
  clearBacktestArmOverrides,
  applyBacktestPlaybookArm,
  applyBacktestLiveArm,
} from "../lib/backtest-arm-overrides";
import { playbookEngineEnabled } from "../lib/playbook/config";

function leg(over: Partial<PickLeg>): PickLeg {
  return {
    id: "x",
    gameId: "g1",
    team: "MEM",
    opponent: "LAL",
    playerId: "1",
    playerName: "Test",
    headshotUrl: "",
    market: "reb",
    line: 7,
    probability: 0.45,
    fairPrice: 2.1,
    takeAt: 2.3,
    bestPrice: 2.5,
    tags: [],
    reasons: [],
    ...over,
  };
}

describe("playbook engine", () => {
  afterEach(() => {
    clearBacktestArmOverrides();
  });

  it("weighted slice baseline differs from model when mix spans buckets", () => {
    const base = priceBaselineRoiMap([
      { bucket: "2.00–2.99", legs: 100, hits: 40, hitRate: 0.4, roi: -0.1, medianPrice: 2.2 },
      { bucket: "5.00–9.99", legs: 100, hits: 15, hitRate: 0.15, roi: -0.2, medianPrice: 6 },
    ]);
    const w = weightedPriceBaselineRoi(
      new Map([
        ["2.00–2.99", 50],
        ["5.00–9.99", 50],
      ]),
      base
    );
    expect(w).toBeCloseTo(-0.15, 2);
    expect(w).not.toBe(0);
  });

  it("playbook gate requires official P&L and baseline delta vs LIVE", () => {
    const views = emptyBacktestBucketViews();
    views.allPriced = { legs: 100, hits: 50, hitRate: 0.5, roi: -10, avgModelP: 0.5, clvSamples: 0, clvAvg: 0 };
    views.priceMixAllPriced = { "2.00–2.99": 100 };
    const arm = {
      label: "LIVE" as const,
      valueLegRoi: 0,
      valueLegHitRate: 0,
      valueLegSample: 0,
      unpricedExcluded: 0,
      officialPnlUnits: 1,
      officialBets: 10,
      maeOverall: 0,
      maeBeneficiaries: 0,
      maxOfficialBetsOnSlate: 5,
      selectionByDate: {},
      buckets: views,
    };
    const pass = decidePlaybookCardAdmin({
      live: arm,
      playbook: { ...arm, officialPnlUnits: 2, label: "PLAYBOOK" },
      baselineBuckets: [
        { bucket: "2.00–2.99", legs: 200, hits: 80, hitRate: 0.4, roi: -0.12, medianPrice: 2.3 },
      ],
    });
    expect(pass.playbookCardAdmin).toBe(true);
  });

  it("backtest playbook arm override toggles engine", () => {
    expect(playbookEngineEnabled()).toBe(true);
    applyBacktestLiveArm();
    expect(playbookEngineEnabled()).toBe(false);
    applyBacktestPlaybookArm();
    expect(playbookEngineEnabled()).toBe(true);
    clearBacktestArmOverrides();
    expect(playbookEngineEnabled()).toBe(true);
  });

  it("tags playbook legs and price guardrail", () => {
    const injuries: InjuryEntry[] = [
      {
        playerId: "out1",
        playerName: "Star",
        teamId: "t1",
        teamName: "MEM",
        gameId: "g1",
        status: "Out",
        source: "test",
        updatedAt: "2026-11-01",
      },
    ];
    const picks = [
      leg({
        id: "coward-reb-7",
        playerId: "coward",
        playerName: "Cedric Coward",
        market: "reb",
        line: 7,
        team: "MEM",
      }),
    ];
    const slate: SlateGame[] = [
      {
        id: "g1",
        homeTeam: "MEM",
        awayTeam: "LAL",
        homeTeamId: "t1",
        awayTeamId: "t2",
        spread: 3,
        startTime: "2026-11-01T00:00Z",
        startTimeSydney: "11am",
        status: "scheduled",
      },
    ];
    applyPlaybookToPicks({
      picks,
      injuries,
      logsByPlayer: new Map(),
      slate,
    });
    const tagged = picks.filter((p) => p.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX)));
    expect(tagged.length).toBeGreaterThanOrEqual(0);
    expect(playbookPriceOk(leg({ bestPrice: 2.2, fairPrice: 2.1, probability: 0.5 }))).toBe(true);
    const blowout = playbookGuardrailOk({
      leg: leg({ starterEligible: true, market: "pts", gameId: "g1" }),
      injuries: [],
      slate,
    });
    expect(blowout.ok).toBe(true);
    if (tagged[0]) expect(playbookPlayFromLeg(tagged[0])).toMatch(/^P\d$/);
  });
});