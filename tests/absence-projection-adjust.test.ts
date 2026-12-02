import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "../lib/types";
import type { PerMinuteRates, ProjectedStats } from "../lib/baseline";
import { projectBaseline } from "../lib/baseline";
import {
  applyTeamAbsenceProjection,
  enrichAbsencePlaybookReasons,
} from "../lib/absence-projection-adjust";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg } from "../lib/types";

function log(
  id: string,
  date: string,
  minutes: number,
  reb: number,
  pts = 10,
  ast = 2
): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts,
    reb,
    ast,
    threes: 1,
    started: minutes >= 28,
  };
}

function baseTeam(): {
  profiles: PlayerProfile[];
  injuries: InjuryEntry[];
  gameLogsByPlayer: Map<string, PlayerGameLog[]>;
  adjusted: Map<string, ProjectedStats>;
  rates: Map<string, PerMinuteRates>;
  reasons: Map<string, string[]>;
} {
  const ben: PlayerProfile = {
    id: "ben",
    name: "Beneficiary",
    teamId: "t1",
    teamName: "Team",
    position: "C",
    age: 24,
    headshotUrl: "",
    seasonAvgMinutes: 26,
    gameLogs: [],
  };
  const out: PlayerProfile = {
    id: "out",
    name: "Myles Turner",
    teamId: "t1",
    teamName: "Team",
    position: "C",
    age: 28,
    headshotUrl: "",
    seasonAvgMinutes: 30,
    gameLogs: [],
  };
  const rates: PerMinuteRates = { pts: 0.5, reb: 0.45, ast: 0.1, threes: 0.08 };
  const base = projectBaseline(rates, 24);
  return {
    profiles: [ben, out],
    injuries: [
      {
        playerId: "out",
        playerName: "Myles Turner",
        teamId: "t1",
        teamName: "Team",
        status: "Out",
      },
    ],
    gameLogsByPlayer: new Map(),
    adjusted: new Map([["ben", { ...base }]]),
    rates: new Map([["ben", { ...rates }]]),
    reasons: new Map(),
  };
}

describe("absence projection adjust", () => {
  it("3 without games lifts minutes and reb materially", () => {
    const ctx = baseTeam();
    const withGames = ["w1", "w2", "w3", "w4", "w5"].map((id, i) =>
      log(id, `2026-11-${20 + i}`, 24, 6)
    );
    const withoutGames = ["wo1", "wo2", "wo3"].map((id, i) =>
      log(id, `2026-11-${10 + i}`, 31, 12)
    );
    ctx.gameLogsByPlayer.set("ben", [...withGames, ...withoutGames]);
    ctx.gameLogsByPlayer.set(
      "out",
      withGames.map((g) => log(g.gameId, g.date, 30, 8))
    );

    const meta = applyTeamAbsenceProjection({ ...ctx, players: ctx.profiles });
    const m = meta.get("ben");
    expect(m?.withoutSampleGames).toBe(3);
    const after = ctx.adjusted.get("ben")!;
    expect(after.minutes).toBeGreaterThan(27);
    expect(after.reb).toBeGreaterThan(9);
    expect(m?.reasonSnippet).toMatch(/Turner out: \d+ min, [\d.]+ reb in 3 games/);
  });

  it("0 without games leaves projection unchanged", () => {
    const ctx = baseTeam();
    const withGames = ["w1", "w2", "w3"].map((id, i) => log(id, `2026-11-${10 + i}`, 24, 6));
    ctx.gameLogsByPlayer.set("ben", withGames);
    ctx.gameLogsByPlayer.set(
      "out",
      withGames.map((g) => log(g.gameId, g.date, 30, 8))
    );
    const before = { ...ctx.adjusted.get("ben")! };
    const meta = applyTeamAbsenceProjection({ ...ctx, players: ctx.profiles });
    expect(meta.size).toBe(0);
    expect(ctx.adjusted.get("ben")).toEqual(before);
  });

  it("two absences cap beneficiary at 40 minutes", () => {
    const ctx = baseTeam();
    ctx.profiles.push({
      id: "out2",
      name: "T. Haliburton",
      teamId: "t1",
      teamName: "Team",
      position: "G",
      age: 24,
      headshotUrl: "",
      seasonAvgMinutes: 32,
      gameLogs: [],
    });
    ctx.injuries.push({
      playerId: "out2",
      playerName: "Tyrese Haliburton",
      teamId: "t1",
      teamName: "Team",
      status: "Doubtful",
    });
    const withoutGames = Array.from({ length: 5 }, (_, i) =>
      log(`wo${i}`, `2026-11-${25 + i}`, 38, 14)
    );
    ctx.gameLogsByPlayer.set("ben", withoutGames);
    ctx.gameLogsByPlayer.set("out", []);
    ctx.gameLogsByPlayer.set("out2", []);

    applyTeamAbsenceProjection({ ...ctx, players: ctx.profiles });
    expect(ctx.adjusted.get("ben")!.minutes).toBeLessThanOrEqual(40);
  });

  it("R2 reason quotes without-sample numbers", () => {
    const meta = new Map([
      [
        "ben",
        {
          absenceAdjusted: true,
          withoutSampleGames: 2,
          absentLabel: "Turner",
          reasonSnippet: "Turner out: 30 min, 12.0 reb in 2 games",
          preStats: projectBaseline(
            { pts: 0.5, reb: 0.4, ast: 0.1, threes: 0.08 },
            24
          ),
        },
      ],
    ]);
    const leg: PickLeg = {
      id: "ben-reb-10",
      gameId: "g1",
      team: "Team",
      opponent: "Opp",
      playerId: "ben",
      playerName: "Beneficiary",
      headshotUrl: "",
      market: "reb",
      line: 10,
      probability: 0.51,
      modelProbability: 0.51,
      fairPrice: 1.96,
      takeAt: 2.1,
      tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
      reasons: [],
    };
    enrichAbsencePlaybookReasons([leg], meta);
    const texts = leg.reasons.map((r) => (typeof r === "string" ? r : r.text));
    expect(texts.some((t) => t.includes("Turner out: 30 min, 12.0 reb in 2 games"))).toBe(true);
  });
});