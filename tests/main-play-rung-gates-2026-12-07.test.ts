import { describe, expect, it } from "vitest";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { buildMultis } from "../lib/multis";
import { qualifiesMainPlaySlateLeg } from "../lib/main-play-slate-builder";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import {
  lineAboveAbsenceSampleAvg,
  passesBuilderRungGates,
  priceMoreThan10PctUnderFair,
} from "../lib/playbook/builder-rung-gates";
import { absencePerMinuteSupportLine, attachAbsencePerMinuteSupportReason } from "../lib/absence-per-minute-reason";

function baseLeg(
  over: Partial<PickLeg> & Pick<PickLeg, "id" | "playerId" | "playerName" | "team" | "gameId" | "market" | "line">
): PickLeg {
  const tags = over.tags ?? [`${PLAYBOOK_TAG_PREFIX}R3`, "absence-freshness:ESTABLISHED"];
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
    ...over,
    tags,
  };
}

function game(
  id: string,
  date: string,
  minutes: number,
  pts: number,
  absentPlaying: boolean,
  absentId: string,
  logs: Map<string, PlayerGameLog[]>
): PlayerGameLog {
  const row: PlayerGameLog = {
    gameId: id,
    date,
    minutes,
    pts,
    reb: 4,
    ast: 3,
    threes: 1,
    teamId: "t",
    started: true,
  };
  const absent = logs.get(absentId) ?? [];
  logs.set(absentId, [
    ...absent,
    { ...row, gameId: id, minutes: absentPlaying ? 32 : 0, pts: absentPlaying ? 20 : 0 },
  ]);
  return row;
}

describe("Main Play rung gates — 2026-12-07", () => {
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
    seasonAvg: { pts: 20, reb: 3, ast: 5 },
    bookiePrices: { Sportsbet: 3.32, Ladbrokes: 3.25, Neds: 3.25 },
    bestPrice: 3.25,
    bestBookie: "Ladbrokes",
  });

  const ayo = baseLeg({
    id: "4397002-pts-25",
    playerId: "4397002",
    playerName: "Ayo Dosunmu",
    team: "Minnesota Timberwolves",
    gameId: "min-clip",
    market: "pts",
    line: 25,
    probability: 0.42,
    fairPrice: 3.85,
    tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
    reasons: [
      {
        type: "injury",
        text: "Edwards out → Dosunmu 19.6 pts in 19 games without him (vs 12.0 avg), 28 min",
      },
    ],
    withoutSampleGames: 19,
    seasonAvg: { pts: 12, reb: 3, ast: 4 },
    bookiePrices: { Ladbrokes: 3.25 },
    bestPrice: 3.25,
    bestBookie: "Ladbrokes",
  });

  it("Ayo 25+ fails line-above-avg and >10% under fair", () => {
    expect(lineAboveAbsenceSampleAvg(ayo)).toBe(true);
    expect(priceMoreThan10PctUnderFair(ayo, "Ladbrokes")).toBe(true);
    expect(passesBuilderRungGates(ayo, "Ladbrokes", {})).toBe(false);
  });

  it("Main Play picks Hyland for MIN, not Ayo 25+", () => {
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
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Mykhailiuk out → Peterson 22.8 pts in 5 games without him (vs 14.9 avg), 36 min",
        },
      ],
      withoutSampleGames: 5,
      bookiePrices: { Ladbrokes: 2.05 },
      bestPrice: 2.05,
      bestBookie: "Ladbrokes",
    });
    const sharp = baseLeg({
      id: "5106058-pts-10",
      playerId: "5106058",
      playerName: "Emanuel Sharp",
      team: "Houston Rockets",
      gameId: "hou-phx",
      market: "pts",
      line: 10,
      probability: 0.5,
      fairPrice: 2,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Adams out → Sharp 12.0 pts in 5 games without him (vs 2.9 avg), 22 min",
        },
      ],
      withoutSampleGames: 5,
      bookiePrices: { Ladbrokes: 2.2 },
      bestPrice: 2.2,
      bestBookie: "Ladbrokes",
    });
    const picks = [hyland, ayo, peterson, sharp];
    const injuries = [
      {
        playerId: "lamelo-ball",
        playerName: "LaMelo Ball",
        status: "Out",
        team: "Minnesota Timberwolves",
      },
      {
        playerId: "4397002",
        playerName: "Ayo Dosunmu",
        status: "Out",
        team: "Minnesota Timberwolves",
      },
      {
        playerId: "ant-edwards",
        playerName: "Anthony Edwards",
        status: "Out",
        team: "Minnesota Timberwolves",
      },
      {
        playerId: "svi-mykhailiuk",
        playerName: "Svi Mykhailiuk",
        status: "Out",
        team: "Utah Jazz",
      },
      {
        playerId: "steven-adams",
        playerName: "Steven Adams",
        status: "Out",
        team: "Houston Rockets",
      },
    ] as import("../lib/types").InjuryEntry[];
    const slateCtx = { picks, injuries, slateSize: 7 };
    expect(qualifiesMainPlaySlateLeg(hyland, "Ladbrokes", slateCtx)).toBe(true);
    const angleCtx = buildAngleFirstContext({ picks, injuries });
    const { bets, notBuilt } = buildMultis(
      structuredClone(picks),
      7,
      300,
      undefined,
      [],
      undefined,
      [],
      angleCtx
    );
    expect(passesBuilderRungGates(ayo, "Ladbrokes", {})).toBe(false);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main).toBeDefined();
    const legs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    expect(legs.some((l) => l.id === "4397002-pts-25")).toBe(false);
    expect(legs.some((l) => l.playerName === "Bones Hyland")).toBe(true);
    const minLeg = legs.find((l) => l.team === "Minnesota Timberwolves");
    expect(minLeg?.playerName).toBe("Bones Hyland");
    expect(notBuilt.find((n) => n.type === "mainPlay")).toBeUndefined();
  });

  it("Peterson per-minute support line after angle", () => {
    const logs = new Map<string, PlayerGameLog[]>();
    const absentId = "myk";
    const benId = "5041955";
    const dates = ["2026-11-01", "2026-11-03", "2026-11-05", "2026-11-07"];
    const benGames: PlayerGameLog[] = [];
    dates.forEach((d, i) => {
      benGames.push(game(`g${i}`, d, 36, 22, false, absentId, logs));
    });
    dates.forEach((d, i) => {
      benGames.push(game(`gw${i}`, d, 30, 14, true, absentId, logs));
    });
    logs.set(benId, benGames);
    const leg = baseLeg({
      playerId: benId,
      playerName: "Darryn Peterson",
      team: "Utah Jazz",
      market: "pts",
      line: 20,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
      reasons: [
        {
          type: "injury",
          text: "Mykhailiuk out → Peterson 22.8 pts in 4 games without him (vs 14.9 avg), 36 min",
        },
      ],
    });
    const injuries = [
      {
        playerId: absentId,
        playerName: "Svi Mykhailiuk",
        teamName: "Utah Jazz",
        status: "Out" as const,
        source: "NBA Official",
      },
    ];
    const line = absencePerMinuteSupportLine({ leg, injuries, logsByPlayer: logs });
    expect(line).toMatch(/pts\/min without Mykhailiuk/);
    expect(line).toMatch(/season\)/);
    attachAbsencePerMinuteSupportReason(leg, injuries, logs);
    expect(leg.reasons[1]?.text).toMatch(/pts\/min without Mykhailiuk/);
  });
});