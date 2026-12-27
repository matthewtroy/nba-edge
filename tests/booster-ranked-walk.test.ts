import { describe, expect, it } from "vitest";
import { buildMultis } from "../lib/multis";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function synthMain(
  i: number,
  gameId: string,
  playerId: string,
  line: number,
  fair: number,
  books: Record<string, number>,
  probability = 0.65
): PickLeg {
  const px = books.Sportsbet ?? books.TAB ?? Object.values(books)[0];
  return {
    id: `leg-${i}-${line}`,
    gameId,
    team: `Team${i}`,
    opponent: "Opp",
    playerId,
    playerName: `Player ${i}`,
    headshotUrl: "",
    market: "pts",
    line,
    probability,
    fairPrice: fair,
    takeAt: fair * 1.08,
    starter: true,
    starterEligible: true,
    tags:
      probability >= 0.6
        ? ["Value", `${PLAYBOOK_TAG_PREFIX}R2`]
        : [`${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    confluence: 2,
    signals: { PRICE: { active: true }, FORM: { active: true, label: "L10 65%" } },
    bookiePrices: books,
    bestBookie: books.Sportsbet != null ? "Sportsbet" : "TAB",
    bestPrice: px,
    reasonLine: "7/10 hits at line",
    recentTenVsLine: Array(10).fill("hit") as PickLeg["recentTenVsLine"],
  };
}

describe("Booster Sportsbet leg walk", () => {
  it("first leg missing stepped line uses next priced rung at Main bookie", () => {
    const picks: PickLeg[] = [
      synthMain(1, "g1", "p1", 20, 1.55, { Sportsbet: 2.1 }),
      synthMain(2, "g1", "p1", 25, 2.05, { Sportsbet: 2.4 }),
      synthMain(3, "g1", "p1", 30, 2.35, { Sportsbet: 2.8 }),
      synthMain(4, "g2", "p2", 20, 1.55, { Sportsbet: 2.1, TAB: 1.7 }),
      synthMain(5, "g2", "p2", 25, 2.05, { Sportsbet: 2.6, TAB: 2.6 }),
      synthMain(6, "g3", "p3", 20, 1.55, { Sportsbet: 2.1, TAB: 1.7 }),
      synthMain(7, "g3", "p3", 25, 2.05, { Sportsbet: 2.6, TAB: 2.6 }),
      synthMain(8, "g4", "p4", 20, 1.55, { Sportsbet: 2.1, TAB: 1.7 }),
      synthMain(9, "g4", "p4", 25, 2.05, { Sportsbet: 2.6, TAB: 2.6 }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    const booster = bets.find((b) => b.type === "booster");
    const buildBookie = main?.buildBookie ?? main?.bestBookie;
    expect(buildBookie).toBe("Sportsbet");
    if (booster) {
      expect(booster.buildBookie ?? booster.bestBookie).toBe("Sportsbet");
      const byId = new Map(picks.map((p) => [p.id, p]));
      const firstBooster = byId.get(booster.legs[0])!;
      expect(firstBooster.line).toBeGreaterThanOrEqual(25);
    }
  });

  it("notBuilt reports legs tried at Sportsbet only", () => {
    const picks: PickLeg[] = [
      synthMain(1, "g1", "p1", 20, 1.55, { Sportsbet: 2.1 }),
      synthMain(2, "g1", "p1", 25, 2.05, { Sportsbet: 2.4 }),
      synthMain(3, "g2", "p2", 20, 1.55, { Sportsbet: 2.1 }),
      synthMain(4, "g2", "p2", 25, 2.05, { Sportsbet: 2.6 }),
      synthMain(5, "g3", "p3", 20, 1.55, { Sportsbet: 2.1 }),
      synthMain(6, "g3", "p3", 25, 2.05, { Sportsbet: 2.6 }),
      synthMain(7, "g4", "p4", 20, 1.55, { Sportsbet: 2.1 }),
      synthMain(8, "g4", "p4", 25, 2.05, { Sportsbet: 2.6 }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main?.bestBookie).toBe("Sportsbet");
    const booster = bets.find((b) => b.type === "booster");
    const nb = notBuilt.find((n) => n.type === "booster");
    if (booster) {
      expect(booster.bestBookie).toBe("Sportsbet");
    } else {
      // boosterAllPointsBlocked: all-points Main cannot chain stepped booster at Sportsbet.
      expect(nb?.reason).toMatch(
        /≥2 stepped legs|leg-combos tried|stepped Main legs|Booster slate fallback/i
      );
      expect(nb?.reason).toMatch(/Sportsbet/);
    }
  });
});