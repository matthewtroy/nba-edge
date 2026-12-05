import { describe, expect, it } from "vitest";
import { resolveCiRunModeFromWallClock } from "../lib/ci-external-tick";
import { publishReadsCacheOnly } from "../lib/publish-odds-source";
import { shouldPublishOfficialCard } from "../lib/official-card-time";
import { buildMultis } from "../lib/multis";
import { expandOddsMapForPlayers } from "../lib/odds-attach";
import { resolveSlateOddsMaps } from "../lib/odds-slate-cache";
import type { OddsCacheFile } from "../lib/odds-cache-file";
import type { PickLeg, SlateGame } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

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
  {
    id: "g2",
    startTime: "2026-12-06T05:00:00.000Z",
    startTimeSydney: "4:00 pm",
    homeTeam: "Portland Trail Blazers",
    awayTeam: "Memphis Grizzlies",
    homeTeamId: "22",
    awayTeamId: "29",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

function pricedLeg(
  partial: Partial<PickLeg> & Pick<PickLeg, "id" | "gameId" | "playerId" | "playerName" | "market" | "line" | "team">
): PickLeg {
  const price = partial.bestPrice ?? 1.85;
  return {
    headshotUrl: "",
    opponent: "Opp",
    probability: 0.62,
    fairPrice: 1.4,
    takeAt: 1.5,
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    confluence: 2,
    signals: { PRICE: { active: true }, FORM: { active: true, label: "L10 65%" } },
    bookiePrices: { Sportsbet: price, TAB: price },
    bestBookie: "Sportsbet",
    bestPrice: price,
    reasonLine: "Angle on this stat",
    recentTenVsLine: Array(10).fill("hit") as PickLeg["recentTenVsLine"],
    ...partial,
  };
}

describe("6 Dec publish + prices regression", () => {
  it("9:50pm Sydney tick is scheduled_950 cache-only publish", () => {
    const nineFiftySydney = new Date("2026-12-05T10:50:00.000Z");
    const mode = resolveCiRunModeFromWallClock(nineFiftySydney, {
      nextSlateMissingOfficial: true,
    });
    expect(mode.scheduled_950).toBe("1");
    expect(publishReadsCacheOnly({ scheduled950: true })).toBe(true);
  });

  it("6 Dec regression: stale partial slate snapshot still prices full slate from global cache", () => {
    const cache: OddsCacheFile = {
      lastPulled: "2026-12-05T05:33:39.645Z",
      oddsMap: {
        "derrick white|pts|15": { price: 1.88, bookie: "Sportsbet" },
        "deni avdija|pts|18": { price: 1.9, bookie: "Sportsbet" },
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
      ["Cade Cunningham", "Derrick White", "Deni Avdija"],
      new Map([
        ["cade cunningham", "8"],
        ["derrick white", "2"],
        ["deni avdija", "22"],
      ]),
      { allowGlobalFallback: true }
    );
    expect(maps.best.size).toBeGreaterThanOrEqual(3);
    expect(maps.best.get("cade cunningham|pts|22")?.bookie).toBe("Neds");
    const pricing = expandOddsMapForPlayers(maps.best, [
      "Derrick White",
      "Deni Avdija",
    ]);
    expect(pricing.has("Derrick White|pts|15")).toBe(true);
    expect(pricing.has("Deni Avdija|pts|18")).toBe(true);
  });

  it("attaches cache pull to legs when only global odds map exists", () => {
    const cache: OddsCacheFile = {
      lastPulled: "2026-12-05T05:33:39.645Z",
      oddsMap: {
        "test player|pts|20": { price: 1.9, bookie: "Sportsbet" },
      },
      bySlateDate: {},
    };
    const maps = resolveSlateOddsMaps(
      cache,
      "2026-12-06",
      slate,
      ["Test Player"],
      new Map([["test player", "2"]]),
      { allowGlobalFallback: true }
    );
    expect(maps.best.size).toBeGreaterThan(0);
    expect(maps.lastPulled).toBe(cache.lastPulled);
    const expanded = expandOddsMapForPlayers(maps.best, ["Test Player"]);
    expect(expanded.size).toBeGreaterThan(0);
  });

  it("builds 3-leg Main Play on a 2-game slate (max 2 per game)", () => {
    const leg = (
      partial: Partial<PickLeg> & Pick<PickLeg, "id" | "gameId" | "playerId" | "playerName" | "market" | "line">
    ) => pricedLeg(partial);
    const picks = [
      leg({
        id: "a",
        gameId: "g1",
        team: "Boston Celtics",
        playerId: "p1",
        playerName: "Scorer",
        market: "pts",
        line: 20,
      }),
      leg({
        id: "b",
        gameId: "g1",
        team: "Boston Celtics",
        playerId: "p2",
        playerName: "Passer",
        market: "ast",
        line: 8,
      }),
      leg({
        id: "c",
        gameId: "g2",
        team: "Portland Trail Blazers",
        playerId: "p3",
        playerName: "Other",
        market: "reb",
        line: 8,
      }),
      leg({
        id: "d",
        gameId: "g2",
        team: "Portland Trail Blazers",
        playerId: "p4",
        playerName: "Mate",
        market: "ast",
        line: 6,
      }),
    ];
    const { bets } = buildMultis(picks, 2, 300, undefined, [], undefined, slate);
    const main = bets.find((m) => m.type === "mainPlay");
    expect(main?.legs).toHaveLength(3);
    const perGame = new Map<string, number>();
    for (const id of main!.legs) {
      const g = picks.find((p) => p.id === id)!.gameId;
      perGame.set(g, (perGame.get(g) ?? 0) + 1);
    }
    expect([...perGame.values()].every((n) => n <= 2)).toBe(true);
  });

  it("would publish when scheduled_950 and AU prices exist", () => {
    const leg = pricedLeg({
      id: "x",
      gameId: "g1",
      playerId: "p1",
      playerName: "A",
      market: "pts",
      line: 20,
    });
    const now = new Date("2026-12-05T10:50:00.000Z");
    expect(
      shouldPublishOfficialCard(now, [leg], null, "2026-12-06", {
        scheduled950: true,
      })
    ).toBe(true);
  });
});