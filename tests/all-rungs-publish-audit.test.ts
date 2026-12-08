import { describe, expect, it } from "vitest";
import {
  apiLinesForPlayerMarket,
  unionPricingLines,
} from "../lib/api-rung-ingest";
import { compareStrongestBuildBookie, pickStrongestBuildBookie } from "../lib/build-bookie-selection";
import {
  buildCoverageTable,
  prePublishAuditBlocksPublish,
  runPrePublishAudit,
} from "../lib/pre-publish-audit";
import {
  oddsStaleVsPrepublishWindow,
  resolveSlateOddsPulledAt,
} from "../lib/publish-odds-freshness";
import type { PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { Market } from "../lib/types";

const slate: SlateGame[] = [
  {
    id: "g1",
    startTime: "2026-12-08T00:00:00.000Z",
    startTimeSydney: "11:00 am",
    homeTeam: "A",
    awayTeam: "B",
    homeTeamId: "1",
    awayTeamId: "2",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "market" | "line">): PickLeg {
  return {
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Test Player",
    headshotUrl: "",
    probability: 0.55,
    fairPrice: 1.7,
    takeAt: 1.85,
    tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [],
    ...partial,
  };
}

describe("all rungs ingest", () => {
  it("unionPricingLines keeps canonical and API-only lines", () => {
    const all = new Map<string, Record<string, number>>([
      ["test player|pts|17", { Sportsbet: 1.9 }],
    ]);
    const api = apiLinesForPlayerMarket(all, "Test Player", "pts");
    expect(api).toEqual([17]);
    expect(unionPricingLines("pts", api)).toContain(17);
    expect(unionPricingLines("pts", api)).toContain(15);
  });
});

describe("strongest build bookie", () => {
  it("prefers higher build total on rank tie", () => {
    const picked = pickStrongestBuildBookie([
      { bookie: "A", legs: [], rank: 10, buildTotal: 7.5 },
      { bookie: "B", legs: [], rank: 10, buildTotal: 9.2 },
    ]);
    expect(picked?.bookie).toBe("B");
    expect(
      compareStrongestBuildBookie(
        { bookie: "A", legs: [], rank: 5, buildTotal: 20 },
        { bookie: "B", legs: [], rank: 6, buildTotal: 8 }
      )
    ).toBeGreaterThan(0);
  });
});

describe("pre-publish audit", () => {
  it("flags non-monotonic fair ladder as red", () => {
    const picks = [
      leg({ id: "a", market: "pts", line: 10, probability: 0.65, fairPrice: 1.54 }),
      leg({ id: "b", market: "pts", line: 11, probability: 0.65, fairPrice: 1.4 }),
    ];
    const report = runPrePublishAudit({
      now: new Date("2026-12-09T08:00:00.000Z"),
      slateDate: "2026-12-09",
      slate,
      picks,
      multis: [],
      notBuilt: [],
      injuries: [],
      meta: { lastUpdated: "t", sources: {} },
    });
    expect(report.checks.find((c) => c.id === "pricing_fair_ladder")?.severity).toBe("red");
    expect(prePublishAuditBlocksPublish(report)).toBe(true);
  });

  it("flags model vs L10 hit-rate gap >25pp", () => {
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      [
        "p1",
        Array.from({ length: 10 }, (_, i) => ({
          gameId: `g${i}`,
          date: `2026-11-${String(i + 1).padStart(2, "0")}`,
          opponent: "X",
          minutes: 30,
          pts: 8,
          reb: 4,
          ast: 2,
          threes: 1,
        })),
      ],
    ]);
    const picks = [
      leg({
        id: "hr",
        market: "pts" as Market,
        line: 10,
        probability: 0.7,
        playerId: "p1",
      }),
    ];
    const report = runPrePublishAudit({
      now: new Date("2026-12-09T08:00:00.000Z"),
      slateDate: "2026-12-09",
      slate,
      picks,
      multis: [],
      notBuilt: [],
      injuries: [],
      meta: { lastUpdated: "t", sources: {} },
      logsByPlayer,
    });
    expect(report.checks.find((c) => c.id === "pricing_hit_rate_gap")?.severity).toBe("red");
  });

  it("emits ::error:: on red checks", () => {
    const report = runPrePublishAudit({
      now: new Date("2026-12-07T10:00:00.000Z"),
      slateDate: "2026-12-08",
      slate: [],
      picks: [],
      multis: [],
      notBuilt: [],
      injuries: [],
      meta: { lastUpdated: "t", sources: {} },
      pricedLegCounts: { pts: { total: 0, priced: 0 } },
      oddsCoverage: { eventsProbed: 4 } as never,
      publishTick: true,
      oddsPulledAt: "2026-12-07T06:58:00.000Z",
      scoutLastPullAt: "2026-12-07T09:50:00.000Z",
    });
    expect(prePublishAuditBlocksPublish(report)).toBe(true);
    expect(report.ciLines.some((l) => l.startsWith("::error::"))).toBe(true);
  });

  it("coverage table counts before/after ingest", () => {
    const before = [leg({ id: "a", market: "pts", line: 15 })];
    const after = [
      ...before,
      leg({ id: "b", market: "pts", line: 17, bestPrice: 2.1, bookiePrices: { Sportsbet: 2.1 } }),
    ];
    const rows = buildCoverageTable(before, after);
    const pts = rows.find((r) => r.market === "pts");
    expect(pts?.legsBefore).toBe(1);
    expect(pts?.legsAfter).toBe(2);
    expect(pts?.pricedAfter).toBe(1);
  });
});

describe("publish odds freshness", () => {
  it("uses per-slate snapshot over global lastPulled", () => {
    const at = resolveSlateOddsPulledAt({
      slateDate: "2026-12-08",
      cache: {
        lastPulled: "2026-12-07T06:58:00.000Z",
        bySlateDate: {
          "2026-12-08": {
            lastPulled: "2026-12-07T09:50:00.000Z",
            oddsMap: {},
          },
        },
      },
      scoutLastPullAt: "2026-12-07T09:48:00.000Z",
      publishCacheOnly: true,
    });
    expect(at).toBe("2026-12-07T09:50:00.000Z");
  });

  it("flags stale card vs prepublish window", () => {
    const publishAt = new Date("2026-12-07T08:00:00.000Z");
    const stale = oddsStaleVsPrepublishWindow({
      oddsPulledAt: "2026-12-07T06:58:00.000Z",
      publishAt,
      now: new Date("2026-12-07T08:05:00.000Z"),
    });
    expect(stale).toBe(true);
  });
});