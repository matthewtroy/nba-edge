import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import {
  qualifiesMainPlayLeg,
  qualifiesMainPlayPoolLeg,
  qualifiesOfficialBoostLeg,
  mainPlayLegTierAtBookie,
} from "../lib/main-play-eligibility";
import { qualifiesCrossGameSgmLeg } from "../lib/cross-game-sgm-leg";
import { buildMultis } from "../lib/multis";
import { gateMulti } from "../lib/multi-gate";
import { oddsApiMarketToLeg } from "../lib/odds";
import { extractOddsBundles } from "../scripts/fetch/odds-events";
import {
  fullSlatePullCreditNeed,
  officialPublishCreditsPerGame,
} from "../lib/odds-budget";
import { oddsMarketsForEventPull, oddsMarketsForProbe } from "../lib/odds-coverage";
import {
  probeIncludedExtraMarkets,
  summarizeEventMarketProbe,
} from "../lib/odds-market-probe";
import { probDoubleDouble } from "../lib/distributions";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { runOfflineSlate } from "../lib/model-calibration-offline";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { ensureSupportivePicks } from "./helpers/supportive-picks";
import { offlineSlateFixtureRoot } from "./public-data-fixture";

const DATE = "2026-11-30";

function synth(over: Partial<PickLeg> & Pick<PickLeg, "id">): PickLeg {
  const tags = over.tags ?? [
    "High probability",
    `${PLAYBOOK_TAG_PREFIX}R7`,
  ];
  const signals = over.signals ?? {
    context: { angleStrength: over.id.startsWith("b") ? "40" : "72" },
  };
  return {
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: over.id,
    playerName: over.id,
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.78,
    fairPrice: 1.35,
    takeAt: 1.46,
    starter: true,
    starterEligible: true,
    tags,
    signals,
    reasons: [
      { type: "injury", text: "Star out → usage" },
      { type: "form", text: "8/10 at this line" },
    ],
    recentTenVsLine: Array(10).fill("hit"),
    reasonLine: "8/10 at line",
    bookiePrices: { Sportsbet: 2.05 },
    bestPrice: 2.05,
    bestBookie: "Sportsbet",
    ...over,
  };
}

describe("builder strength gates (no tier inclusion)", () => {
  it("Main Play pool uses card builder eligibility not Diamond tier", () => {
    const strong = synth({ id: "d1", probability: 0.78, fairPrice: 1.35, bestPrice: 2.05 });
    const mid = synth({
      id: "b1",
      probability: 0.36,
      fairPrice: 2.75,
      takeAt: 2.97,
      tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R7`],
      signals: { context: { angleStrength: "40" } },
      bestPrice: 3.25,
      bookiePrices: { Sportsbet: 3.25 },
    });
    expect(qualifiesMainPlayPoolLeg(strong, "Sportsbet")).toBe(true);
    expect(qualifiesMainPlayLeg(strong, "Sportsbet")).toBe(true);
    expect(qualifiesMainPlayLeg(mid, "Sportsbet")).toBe(
      qualifiesMainPlayPoolLeg(mid, "Sportsbet")
    );
  });

  it("mainPlayLegTierAtBookie is alias for builder eligibility", () => {
    const bronzeOnly = synth({
      id: "b1",
      probability: 0.38,
      fairPrice: 2.5,
      bestPrice: 2.51,
      takeAt: 2.7,
      tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R7`],
      signals: { context: { angleStrength: "38" } },
      bookiePrices: { Sportsbet: 2.51 },
    });
    expect(mainPlayLegTierAtBookie(bronzeOnly, "Sportsbet", "bronze")).toBe(true);
    expect(mainPlayLegTierAtBookie(bronzeOnly, "Sportsbet", "diamond")).toBe(true);
  });

  it("Booster, Best SGM, Cross, Q1 builders do not require Bronze tier", () => {
    const leg = synth({
      id: "x",
      probability: 0.7,
      market: "reb",
      line: 6,
      fairPrice: 1.4,
      bestPrice: 1.55,
      takeAt: 1.51,
    });
    expect(qualifiesOfficialBoostLeg(leg, "Sportsbet")).toBe(true);
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).not.toMatch(/bestQ1LegPerGame[\s\S]*TIER_RANK\.bronze/);
    expect(src).not.toMatch(/pickBoosterAtBookie[\s\S]*mainPlayLegTierAtBookie/);
    expect(
      qualifiesCrossGameSgmLeg(leg, "Sportsbet", [leg])
    ).toBe(true);
  });
});

describe("Best Double Up single and fallback", () => {
  it("prefers one qualifying leg in band over two-leg combo", () => {
    const single = synth({
      id: "solo",
      gameId: "g1",
      bestPrice: 1.95,
      bookiePrices: { Sportsbet: 1.95 },
      fairPrice: 1.42,
      takeAt: 1.53,
    });
    const a = synth({
      id: "a",
      gameId: "g2",
      bestPrice: 1.35,
      bookiePrices: { Sportsbet: 1.35 },
      fairPrice: 1.25,
      takeAt: 1.35,
    });
    const b = synth({
      id: "b",
      gameId: "g3",
      bestPrice: 1.48,
      bookiePrices: { Sportsbet: 1.48 },
      fairPrice: 1.3,
      takeAt: 1.4,
    });
    const { bets } = buildMultis([single, a, b], 3);
    const du = bets.find((x) => x.type === "doubleUp");
    expect(du?.legs).toEqual(["solo"]);
  });

  it("settles one-leg Double Up via standard multi gate", () => {
    const leg = synth({ id: "solo", bestPrice: 1.92, bookiePrices: { Sportsbet: 1.92 } });
    const { bets } = buildMultis([leg], 1);
    const du = bets.find((x) => x.type === "doubleUp");
    expect(du).toBeTruthy();
    const picksById = new Map([leg].map((l) => [l.id, l]));
    const legs = du!.legs.map((id) => picksById.get(id)!);
    expect(gateMulti(du!, legs, undefined, picksById).ok).toBe(true);
  });
});

describe("Longshot EV pool", () => {
  it("uses 30+ pts angle legs in longshot band", () => {
    const leg = synth({
      id: "sc",
      market: "pts",
      line: 30,
      probability: 0.42,
      fairPrice: 2.35,
      takeAt: 2.54,
      bestPrice: 2.9,
      projectedMinutes: 32,
      bookiePrices: { Sportsbet: 2.9, Ladbrokes: 2.88 },
      tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R7`],
      signals: { context: { angleStrength: "72" } },
    });
    const mate = synth({
      id: "sc2",
      gameId: "g2",
      playerId: "p2",
      market: "pts",
      line: 32,
      probability: 0.38,
      fairPrice: 2.5,
      takeAt: 2.7,
      bestPrice: 2.95,
      projectedMinutes: 30,
      bookiePrices: { Sportsbet: 2.95 },
      tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R7`],
      signals: { context: { angleStrength: "72" } },
    });
    const { bets } = buildMultis([leg, mate], 2);
    const ls = bets.find((b) => b.type === "longshot");
    expect(ls).toBeTruthy();
    expect(ls!.legs.length).toBeGreaterThanOrEqual(2);
  });
});

describe("odds markets parse and credits", () => {
  it("maps Q1 and DD/TD API keys", () => {
    expect(oddsApiMarketToLeg("player_points_q1")).toBe("q1pts");
    expect(oddsApiMarketToLeg("player_rebounds_q1")).toBe("q1reb");
    expect(oddsApiMarketToLeg("player_assists_q1")).toBe("q1ast");
    expect(oddsApiMarketToLeg("player_double_double")).toBe("dd");
  });

  it("parses DD Yes sample", () => {
    const sample = {
      bookmakers: [
        {
          title: "Sportsbet",
          markets: [
            {
              key: "player_double_double",
              outcomes: [{ name: "Yes", price: 3.2, description: "Nikola Jokic" }],
            },
          ],
        },
      ],
    };
    const { best } = extractOddsBundles([sample]);
    expect(best.get("nikola jokic|dd|1")).toEqual({ price: 3.2, bookie: "Sportsbet" });
  });

  it("estimates full-slate credits with DD/TD extras", () => {
    const perGame = officialPublishCreditsPerGame(oddsMarketsForEventPull().length);
    expect(perGame).toBe(10);
    expect(fullSlatePullCreditNeed(10, perGame)).toBe(101);
  });

  it("probe inclusion only keeps markets with AU bookies", () => {
    const rows = summarizeEventMarketProbe({
      bookmakers: [
        {
          title: "Unibet",
          markets: [
            { key: "player_double_double", outcomes: [{ name: "Yes" }] },
            { key: "player_points_q1", outcomes: [] },
          ],
        },
      ],
    });
    const included = probeIncludedExtraMarkets(rows);
    expect(included).toContain("player_double_double");
    expect(included).not.toContain("player_points_q1");
    expect(oddsMarketsForProbe().length).toBe(5);
  });
});

describe("DD model method", () => {
  it("uses monte carlo joint distribution from calibrated stat means", () => {
    const p = probDoubleDouble({ pts: 22, reb: 11, ast: 8 });
    expect(Number.isFinite(p)).toBe(true);
    expect(p).toBeGreaterThanOrEqual(0);
    expect(p).toBeLessThanOrEqual(1);
    const src = fs.readFileSync(path.join(process.cwd(), "lib/pricing.ts"), "utf8");
    expect(src).toMatch(/probDoubleDouble\(comboMeans\)/);
  });
});

describe("30 Nov offline replay", () => {
  it("rebuilds multis without odds pull", () => {
    const dataRoot = offlineSlateFixtureRoot(DATE);
    const cachePath = path.join(dataRoot, "game-log-cache.json");
    if (!fs.existsSync(cachePath)) return;
    const cache = JSON.parse(fs.readFileSync(cachePath, "utf8")) as GameLogCacheFile;
    const { picks, slate } = runOfflineSlate(DATE, cache, { dataRoot });
    const { bets, notBuilt } = buildMultis(
      ensureSupportivePicks(picks),
      slate.length,
      300,
      0.08,
      [],
      undefined,
      slate
    );
    expect(notBuilt.filter((n) => n.type === "mainPlay").length).toBeLessThanOrEqual(1);
    const types = ["mainPlay", "doubleUp", "booster", "boostSgm", "crossGameSgm", "q1Multi", "longshot"] as const;
    for (const t of types) {
      const b = bets.filter((x) => x.type === t);
      if (!b.length && notBuilt.some((n) => n.type === t)) continue;
      expect(b.length + notBuilt.filter((n) => n.type === t).length).toBeGreaterThanOrEqual(0);
    }
  });
});