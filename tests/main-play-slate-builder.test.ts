import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg } from "../lib/types.js";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply.js";
import {
  compareMainPlaySlateLegs,
  qualifiesMainPlayPointsLeg,
  qualifiesMainPlaySlateLeg,
  mainPlaySlateRank,
} from "../lib/main-play-slate-builder.js";
import { mainPlayPreferenceTier } from "../lib/main-play-preference.js";

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "market" | "playerId">): PickLeg {
  return {
    gameId: "g1",
    team: "AAA",
    line: 10,
    probability: 0.55,
    fairPrice: 1.8,
    bestPrice: 1.9,
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    seasonAvg: { pts: 20, reb: 5, ast: 4 },
    tags: [],
    offeredBookiePrices: { Sportsbet: 1.9 },
    bookiePrices: { Sportsbet: 1.9 },
    ...partial,
  } as PickLeg;
}

describe("main-play-slate-builder", () => {
  it("ranks rebound angles above plain rebound legs", () => {
    const rebAngle = leg({
      id: "a-reb",
      market: "reb",
      playerId: "p1",
      tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
      reasons: [
        {
          type: "injury",
          text: "With Partner out, Big averages 12.0 reb and 30 min over 4 games (season 6.0)",
        },
      ],
      withoutSampleGames: 4,
    });
    const rebPlain = leg({ id: "b-reb", market: "reb", playerId: "p2" });
    expect(mainPlaySlateRank(rebAngle)).toBeGreaterThan(mainPlaySlateRank(rebPlain));
    expect(mainPlayPreferenceTier(rebAngle)).toBeGreaterThan(mainPlayPreferenceTier(rebPlain));
  });

  it("excludes 3pm and legs under $1.50 at bookie", () => {
    const three = leg({
      id: "t",
      market: "3pm",
      playerId: "p3",
      bookiePrices: { Sportsbet: 2.1 },
    });
    const cheap = leg({
      id: "c",
      market: "reb",
      playerId: "p4",
      bookiePrices: { Sportsbet: 1.35 },
    });
    const ctx = { picks: [three, cheap], injuries: [], slateSize: 4 };
    expect(qualifiesMainPlaySlateLeg(three, "Sportsbet", ctx)).toBe(false);
    expect(qualifiesMainPlaySlateLeg(cheap, "Sportsbet", ctx)).toBe(false);
  });

  it("points leg needs usage lead; mate out on multi-game slates", () => {
    const star = leg({
      id: "s",
      market: "pts",
      playerId: "star",
      seasonAvg: { pts: 28, reb: 6, ast: 5 },
      bookiePrices: { Sportsbet: 1.85 },
    });
    const mate = leg({
      id: "m",
      market: "pts",
      playerId: "mate",
      seasonAvg: { pts: 22, reb: 4, ast: 3 },
    });
    const picks = [star, mate];
    expect(qualifiesMainPlayPointsLeg(star, { picks, injuries: [], slateSize: 4 })).toBe(false);
    const mateOut: InjuryEntry[] = [
      { playerId: "mate", team: "AAA", status: "Out", playerName: "Mate" } as InjuryEntry,
    ];
    expect(
      qualifiesMainPlayPointsLeg(star, { picks, injuries: mateOut, slateSize: 4 })
    ).toBe(true);
    expect(
      qualifiesMainPlayPointsLeg(star, { picks, injuries: [], slateSize: 1 })
    ).toBe(true);
  });

  it("orders rebound market ahead of points in sort", () => {
    const rebA = leg({ id: "ra", market: "reb", playerId: "r1" });
    const ptsL = leg({ id: "pl", market: "pts", playerId: "p1" });
    expect(compareMainPlaySlateLegs(ptsL, rebA)).toBeGreaterThan(0);
  });
});
