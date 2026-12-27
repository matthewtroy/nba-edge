import { describe, expect, it } from "vitest";
import {
  isQualifyingMainPlayAngleLeg,
  mainPlayAbsenceLiftFromLeg,
  mainPlayAngleRankKey,
  meaningfulMainPlayAngleLift,
  parseAbsenceStatSample,
  shrunkStatLift,
} from "../lib/main-play-angle-lift";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { buildMultis } from "../lib/multis";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg } from "../lib/types";
import { sampleShrinkWeight } from "../lib/sample-probability";

function baseLeg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "playerId" | "playerName" | "team" | "gameId" | "market" | "line">): PickLeg {
  const tags = partial.tags ?? [`${PLAYBOOK_TAG_PREFIX}R3`, "absence-freshness:ESTABLISHED"];
  if (!tags.some((t) => t.startsWith("absence-freshness:"))) {
    tags.push("absence-freshness:ESTABLISHED");
  }
  return {
    opponent: "Opp",
    headshotUrl: "",
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.1,
    reasons: [],
    starter: true,
    starterEligible: true,
    projectedMinutes: 30,
    bookiePrices: { Sportsbet: 2.1, Ladbrokes: 2.1, Neds: 2.1 },
    bestBookie: "Sportsbet",
    bestPrice: 2.1,
    ...partial,
    tags,
  };
}

describe("main-play-angle-lift thresholds", () => {
  it("shrinks with n/(n+5) like sample-probability", () => {
    expect(shrunkStatLift(10.1, 4)).toBeCloseTo(10.1 * sampleShrinkWeight(4), 10);
  });

  it("Hyland 19.8 vs 9.7 (n=4) is a meaningful angle lift", () => {
    expect(
      meaningfulMainPlayAngleLift({
        stat: "pts",
        without: 19.8,
        season: 9.7,
        games: 4,
      })
    ).toBe(true);
  });

  it("Sabonis 15.8 vs 14.7 (n=5) is not a meaningful angle lift", () => {
    expect(
      meaningfulMainPlayAngleLift({
        stat: "pts",
        without: 15.8,
        season: 14.7,
        games: 5,
      })
    ).toBe(false);
  });

  it("Kuminga 1.8 vs 1.5 3pm (n=4) is not a meaningful angle lift", () => {
    expect(
      meaningfulMainPlayAngleLift({
        stat: "3pm",
        without: 1.8,
        season: 1.5,
        games: 4,
      })
    ).toBe(false);
  });

  it("parses without-sample from absence copy", () => {
    const sample = parseAbsenceStatSample(
      "With Ball out, Hyland averages 19.8 pts and 25 min over 4 games (season 9.7)"
    );
    expect(sample).toEqual({
      without: 19.8,
      season: 9.7,
      stat: "pts",
      games: 4,
    });
  });
});

describe("Main Play 2026-12-07 angle lift ranking", () => {
  it("selects Hyland on a $1.50–4 rung; Sabonis 15+ and Kuminga 2+ threes are not angle legs; max 1 per team", () => {
    const hylandLow = baseLeg({
      id: "4592492-pts-10",
      playerId: "4592492",
      playerName: "Bones Hyland",
      team: "Minnesota Timberwolves",
      gameId: "min-clip",
      market: "pts",
      line: 10,
      probability: 0.679,
      fairPrice: 1.47,
      tags: ["Check news", `${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Ball out → Hyland 20.0 pts in 4 games without him (vs 9.7 avg), 25 min",
        },
      ],
      withoutSampleGames: 4,
      bookiePrices: { Sportsbet: 1.17, Ladbrokes: 1.18, Neds: 1.18 },
      bestPrice: 1.18,
      bestBookie: "Ladbrokes",
    });
    const hyland = baseLeg({
      id: "4592492-pts-20",
      playerId: "4592492",
      playerName: "Bones Hyland",
      team: "Minnesota Timberwolves",
      gameId: "min-clip",
      market: "pts",
      line: 20,
      probability: 0.391,
      fairPrice: 2.55,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Ball out → Hyland 20.0 pts in 4 games without him (vs 9.7 avg), 25 min",
        },
      ],
      withoutSampleGames: 4,
      projectedMinutes: 27,
      starter: true,
      starterEligible: true,
      bookiePrices: { Sportsbet: 3.32, Ladbrokes: 3.25, Neds: 3.25 },
      bestPrice: 3.32,
      bestBookie: "Sportsbet",
    });
    const sabonis = baseLeg({
      id: "3155942-pts-15",
      playerId: "3155942",
      playerName: "Domantas Sabonis",
      team: "Sacramento Kings",
      gameId: "sac-den",
      market: "pts",
      line: 15,
      probability: 0.537,
      fairPrice: 1.84,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`, "breaking-angle"],
      reasons: [
        {
          type: "injury",
          text: "With LaVine out, Sabonis averages 15.8 pts and 29 min over 5 games (season 14.7)",
        },
      ],
      withoutSampleGames: 5,
      bookiePrices: { Sportsbet: 2.03, Ladbrokes: 2.02, Neds: 2.02 },
      bestPrice: 2.03,
      bestBookie: "Sportsbet",
    });
    const kuminga = baseLeg({
      id: "4433247-3pm-2",
      playerId: "4433247",
      playerName: "Jonathan Kuminga",
      team: "Minnesota Timberwolves",
      gameId: "min-clip",
      market: "3pm",
      line: 2,
      probability: 0.449,
      fairPrice: 2.15,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "With Ball out, Kuminga averages 1.8 3pm and 35 min over 4 games (season 1.5)",
        },
      ],
      withoutSampleGames: 4,
      bookiePrices: { Sportsbet: 1.97, Ladbrokes: 2.02, Neds: 2.02 },
      bestPrice: 2.02,
      bestBookie: "Ladbrokes",
    });
    const peterson = baseLeg({
      id: "5041955-pts-20",
      playerId: "5041955",
      playerName: "Darryn Peterson",
      team: "Utah Jazz",
      gameId: "uta-mil",
      market: "pts",
      line: 20,
      probability: 0.489,
      fairPrice: 2.04,
      tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R3`, "breaking-angle"],
      reasons: [
        {
          type: "injury",
          text: "With Mykhailiuk out, Peterson averages 22.8 pts and 36 min over 5 games (season 14.9)",
        },
      ],
      withoutSampleGames: 5,
      bookiePrices: { Sportsbet: 1.9, Ladbrokes: 1.85, Neds: 1.85, TAB: 1.65 },
      bestPrice: 1.9,
      bestBookie: "Sportsbet",
    });
    const sharp = baseLeg({
      id: "5106058-pts-10",
      playerId: "5106058",
      playerName: "Emanuel Sharp",
      team: "Houston Rockets",
      gameId: "hou-phx",
      market: "pts",
      line: 10,
      probability: 0.364,
      fairPrice: 2.75,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Adams out → Sharp 12.0 pts in 5 games without him (vs 2.9 avg), 22 min",
        },
      ],
      withoutSampleGames: 5,
      bookiePrices: { Sportsbet: 2.5, Ladbrokes: 2.5, Neds: 2.5, TAB: 2.5 },
      bestPrice: 2.5,
      bestBookie: "Sportsbet",
    });
    const gobert = baseLeg({
      id: "3032976-pts-10",
      playerId: "3032976",
      playerName: "Rudy Gobert",
      team: "Minnesota Timberwolves",
      gameId: "min-clip",
      market: "pts",
      line: 10,
      probability: 0.538,
      fairPrice: 1.86,
      tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "With Ball out, Gobert averages 13.7 pts and 30 min over 3 games (season 7.7)",
        },
      ],
      withoutSampleGames: 3,
      bookiePrices: { Sportsbet: 1.7, Ladbrokes: 1.82, Neds: 1.82 },
      bestPrice: 1.82,
      bestBookie: "Ladbrokes",
    });

    expect(isQualifyingMainPlayAngleLeg(hyland)).toBe(true);
    expect(isQualifyingMainPlayAngleLeg(sabonis)).toBe(false);
    expect(isQualifyingMainPlayAngleLeg(kuminga)).toBe(false);
    expect(mainPlayAngleRankKey(hyland)).toBeGreaterThan(mainPlayAngleRankKey(gobert));
    expect(mainPlayAbsenceLiftFromLeg(sabonis)?.shrunkLift).toBeLessThan(2);

    // qualifiesMainPlaySlateLeg pool filter: points legs need injury context on multi-game slates.
    const picks = [hyland, peterson, sharp];
    const injuries = [
      {
        playerId: "lamelo-ball",
        playerName: "LaMelo Ball",
        status: "Out",
        team: "Minnesota Timberwolves",
        teamId: "min",
      },
      {
        playerId: "svi-mykhailiuk",
        playerName: "Svi Mykhailiuk",
        status: "Out",
        team: "Utah Jazz",
        teamId: "uta",
      },
      {
        playerId: "steven-adams",
        playerName: "Steven Adams",
        status: "Out",
        team: "Houston Rockets",
        teamId: "hou",
      },
    ] as import("../lib/types").InjuryEntry[];
    const angleCtx = buildAngleFirstContext({ picks, injuries });
    const { bets } = buildMultis(picks, 7, 300, undefined, [], undefined, [], angleCtx);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main).toBeDefined();
    const legs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    expect(legs.some((l) => l.playerName === "Bones Hyland")).toBe(true);
    const hylandLeg = legs.find((l) => l.playerName === "Bones Hyland")!;
    const hylandPrice =
      (main!.bestBookie && hylandLeg.bookiePrices?.[main!.bestBookie]) ??
      hylandLeg.bestPrice ??
      0;
    expect(hylandPrice).toBeGreaterThanOrEqual(1.5);
    expect(hylandPrice).toBeLessThanOrEqual(4);
    expect(legs.some((l) => l.id === "3155942-pts-15")).toBe(false);
    expect(legs.some((l) => l.id === "4433247-3pm-2")).toBe(false);
    const teams = new Set(legs.map((l) => l.team));
    expect(teams.size).toBe(legs.length);
    expect(main!.summary).toMatch(/angle/);
  });
});
