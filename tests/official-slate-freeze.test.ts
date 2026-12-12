import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import {
  officialPricedLegHalvingLine,
  officialSlateIsPublished,
  refreshFrozenPickPrices,
  shouldFreezeOfficialSlatePicks,
} from "../lib/official-slate-freeze";
import { resolveSlateOddsMaps } from "../lib/odds-slate-cache";
import { publishSlateAlertLines } from "../lib/publish-slate-alerts";
import type { OddsCacheFile } from "../lib/odds-cache-file";
import type { PickLeg, SlateGame } from "../lib/types";
import type { OfficialCardFile } from "../lib/official-card-time";

const slate: SlateGame[] = [
  {
    id: "g1",
    startTime: "2026-12-06T00:30:00.000Z",
    startTimeSydney: "11:30 am",
    homeTeam: "Detroit Pistons",
    awayTeam: "Boston Celtics",
    homeTeamId: "8",
    awayTeamId: "2",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

const card: OfficialCardFile = {
  lockedAt: "2026-12-05T13:10:04.610Z",
  publishedAt: "2026-12-05T13:10:04.610Z",
  slateDate: "2026-12-06",
  bookie: "Ladbrokes",
  legSnapshots: {},
  multis: [],
  notBuilt: [],
  whatChanged: [],
  injuries: [],
};

describe("official slate freeze", () => {
  it("detects published official slates", () => {
    expect(officialSlateIsPublished(card, "2026-12-06")).toBe(true);
    expect(officialSlateIsPublished(card, "2026-12-07")).toBe(false);
  });

  it("freezes picks after publish unless publishing again", () => {
    expect(
      shouldFreezeOfficialSlatePicks({
        card,
        tipDate: "2026-12-06",
      })
    ).toBe(true);
    expect(
      shouldFreezeOfficialSlatePicks({
        card,
        tipDate: "2026-12-06",
        publishNow: true,
      })
    ).toBe(false);
    expect(
      shouldFreezeOfficialSlatePicks({
        card,
        tipDate: "2026-12-06",
        speedAtPublish: true,
      })
    ).toBe(false);
    expect(
      shouldFreezeOfficialSlatePicks({
        card,
        tipDate: "2026-12-06",
        republishCard: true,
      })
    ).toBe(false);
  });

  it("refreshes prices without rebuilding leg ids", () => {
    const picks: PickLeg[] = [
      {
        id: "a",
        gameId: "g1",
        playerId: "1",
        playerName: "Cade Cunningham",
        headshotUrl: "",
        team: "Detroit Pistons",
        opponent: "Boston Celtics",
        market: "pts",
        line: 22,
        probability: 0.55,
        fairPrice: 1.8,
        takeAt: 1.9,
        bestPrice: 1.7,
        bestBookie: "TAB",
        bookiePrices: { TAB: 1.7 },
        tags: [],
        reasons: [],
      } as PickLeg,
    ];
    const best = new Map([
      ["cade cunningham|pts|22", { price: 1.95, bookie: "Neds" }],
    ]);
    const all = new Map([["cade cunningham|pts|22", { Neds: 1.95, TAB: 1.88 }]]);
    const out = refreshFrozenPickPrices(picks, best, all, "2026-12-05T05:33:39.645Z");
    expect(out[0]!.id).toBe("a");
    expect(out[0]!.bestPrice).toBe(1.95);
    expect(out[0]!.bestBookie).toBe("Neds");
    expect(out[0]!.bookiePrices?.TAB).toBe(1.88);
  });

  it("errors when official priced legs halve", () => {
    const line = officialPricedLegHalvingLine({
      tipDate: "2026-12-06",
      priorPriced: 360,
      nextPriced: 4,
      officialPublished: true,
    });
    expect(line).toMatch(/^::error::/);
    expect(
      publishSlateAlertLines({
        now: new Date("2026-12-06T02:00:00.000Z"),
        tipDate: "2026-12-06",
        slateGameCount: 2,
        picks: [{ id: "x", bestPrice: 2 } as PickLeg],
        meta: { officialCard: { slateDate: "2026-12-06", lockedAt: "", bookie: "x" } },
        officialPublished: true,
        publishTick: false,
        priorPricedLegs: 360,
      }).some((l) => l.includes("dropped 360"))
    ).toBe(true);
  });

  it("does not attach another slate's global odds when this slate has no snapshot", () => {
    const cache: OddsCacheFile = {
      oddsMap: { "jalen brunson|pts|25": { price: 1.9, bookie: "Neds" } },
      bySlateDate: {
        "2026-11-26": {
          lastPulled: "2026-11-25T10:29:00.533Z",
          oddsMap: { "jalen brunson|pts|25": { price: 1.9, bookie: "Neds" } },
        },
      },
    };
    const maps = resolveSlateOddsMaps(
      cache,
      "2026-11-28",
      slate,
      ["Jalen Brunson"],
      new Map([["jalen brunson", "8"]])
    );
    expect(maps.best.size).toBe(0);
  });

  it("merges global odds by default on partial slate snapshots", () => {
    const cache: OddsCacheFile = {
      oddsMap: {
        "derrick white|pts|15": { price: 1.88, bookie: "Sportsbet" },
        "cade cunningham|pts|22": { price: 1.92, bookie: "TAB" },
      },
      bySlateDate: {
        "2026-12-06": {
          lastPulled: "2026-12-05T05:33:39.645Z",
          oddsMap: {
            "cade cunningham|pts|22": { price: 1.95, bookie: "Neds" },
            "damian lillard|pts|20": { price: 2.1, bookie: "Sportsbet" },
          },
        },
      },
    };
    const maps = resolveSlateOddsMaps(
      cache,
      "2026-12-06",
      slate,
      ["Cade Cunningham", "Derrick White"],
      new Map([
        ["cade cunningham", "8"],
        ["derrick white", "2"],
      ])
    );
    expect(maps.best.get("cade cunningham|pts|22")?.bookie).toBe("Neds");
    expect(maps.best.get("derrick white|pts|15")?.price).toBe(1.88);
  });

  it("slate-bundle wires official freeze helpers", () => {
    const src = readFileSync(
      path.join(process.cwd(), "scripts/slate-bundle.ts"),
      "utf8"
    );
    expect(src).toContain("shouldFreezeOfficialSlatePicks");
    expect(src).toContain("refreshFrozenPickPrices");
    expect(src).toContain("official freeze");
  });
});