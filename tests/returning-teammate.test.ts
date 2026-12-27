import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "../lib/types";
import type { TeamContext } from "../lib/injury-redistribution";
import { perMinuteRates, projectBaseline, projectedMinutes } from "../lib/baseline";
import {
  applyReturningNoHistory,
  applyReturningTeammateWithHistory,
  consecutiveMissedStreak,
  isNoHistoryReturnCandidate,
  missedInLast10,
  returningTeammateSampleNote,
} from "../lib/returning-teammate";
import { applyTeammateReturnRoleRisk, legHasNegativeRoleRisk } from "../lib/role-risk";

const base: PlayerGameLog = {
  gameId: "g0",
  minutes: 30,
  pts: 15,
  reb: 5,
  ast: 4,
  threes: 1,
  date: "2026-11-01",
};

function log(id: string, minutes: number, pts: number, date: string): PlayerGameLog {
  return { ...base, gameId: id, minutes, pts, date };
}

describe("returning teammate with history", () => {
  it("starter missed 6 of last 10: negative back reason and lower projection", () => {
    const starLogs: PlayerGameLog[] = [
      log("e", 0, 0, "2026-11-27"),
      log("f", 0, 0, "2026-11-26"),
      log("g", 0, 0, "2026-11-25"),
      log("h", 0, 0, "2026-11-24"),
      log("i", 0, 0, "2026-11-23"),
      log("a", 33, 22, "2026-11-18"),
      log("b", 33, 21, "2026-11-17"),
      log("c", 33, 23, "2026-11-16"),
      log("d", 33, 22, "2026-11-15"),
      log("j", 0, 0, "2026-11-14"),
    ];
    const wingLogs: PlayerGameLog[] = [
      log("e", 32, 22, "2026-11-27"),
      log("f", 33, 21, "2026-11-26"),
      log("g", 32, 23, "2026-11-25"),
      log("h", 33, 20, "2026-11-24"),
      log("i", 32, 22, "2026-11-23"),
      log("a", 30, 9, "2026-11-18"),
      log("b", 31, 8, "2026-11-17"),
      log("c", 30, 10, "2026-11-16"),
      log("d", 31, 9, "2026-11-15"),
    ];
    expect(missedInLast10(starLogs)).toBeGreaterThanOrEqual(6);

    const star: PlayerProfile = {
      id: "star",
      name: "Dylan Harper",
      teamId: "1",
      teamName: "Team",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 33,
      gameLogs: starLogs,
    };
    const wing: PlayerProfile = {
      id: "wing",
      name: "Julian Champagnie",
      teamId: "1",
      teamName: "Team",
      position: "F",
      headshotUrl: "",
      seasonAvgMinutes: 30,
      gameLogs: wingLogs,
    };
    const logs = new Map([
      [star.id, starLogs],
      [wing.id, wingLogs],
    ]);
    const rates = new Map();
    const adjusted = new Map();
    const baseStats = new Map();
    for (const p of [star, wing]) {
      const r = perMinuteRates(p.gameLogs)!;
      rates.set(p.id, r);
      const b = projectBaseline(r, projectedMinutes(p.gameLogs));
      baseStats.set(p.id, b);
      adjusted.set(p.id, { ...b });
    }
    const beforePts = adjusted.get("wing")!.pts;
    const injury: InjuryEntry = {
      playerId: star.id,
      playerName: star.name,
      teamId: "1",
      teamName: "Team",
      gameId: "g",
      status: "Probable",
      source: "test",
      updatedAt: "",
    };
    const team: TeamContext = {
      players: [star, wing],
      injuries: [injury],
      gameLogsByPlayer: logs,
    };
    const reasons = new Map<string, string[]>();
    const returnCtx = new Map();
    applyTeammateReturnRoleRisk(team, baseStats, rates, adjusted, reasons, returnCtx);
    expect(adjusted.get("wing")!.pts).toBeLessThan(beforePts);
    const wingReasons = reasons.get("wing") ?? [];
    expect(
      wingReasons.some((r) => /Harper back(?: \(\d+ games missed\))?: fewer .+ expected/i.test(r))
    ).toBe(true);
  });
});

describe("no-history returner", () => {
  it("0 season games: minutes shift, role risk note, exclude at 15% drop", () => {
    const returner: PlayerProfile = {
      id: "ret",
      name: "Lonzo Ball",
      teamId: "1",
      teamName: "Team",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 0,
      gameLogs: [{ ...base, gameId: "x", minutes: 0, date: "2025-04-01" }],
    };
    const guard: PlayerProfile = {
      id: "g1",
      name: "Other Guard",
      teamId: "1",
      teamName: "Team",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 34,
      gameLogs: [
        log("1", 34, 18, "2026-11-23"),
        log("2", 35, 17, "2026-11-22"),
        log("3", 33, 19, "2026-11-21"),
        log("4", 34, 20, "2026-11-20"),
      ],
    };
    const inj: InjuryEntry = {
      playerId: "ret",
      playerName: "Lonzo Ball",
      teamId: "1",
      teamName: "Team",
      gameId: "g",
      status: "Questionable",
      source: "test",
      updatedAt: "",
    };
    expect(isNoHistoryReturnCandidate(returner, [inj]).active).toBe(true);
    expect(consecutiveMissedStreak(returner.gameLogs)).toBeGreaterThanOrEqual(1);

    const logs = new Map([
      [returner.id, returner.gameLogs],
      [guard.id, guard.gameLogs],
    ]);
    const rates = new Map();
    const adjusted = new Map();
    const baseStats = new Map();
    for (const p of [returner, guard]) {
      const r = perMinuteRates(p.gameLogs);
      if (!r) continue;
      rates.set(p.id, r);
      const b = projectBaseline(r, projectedMinutes(p.gameLogs));
      baseStats.set(p.id, b);
      adjusted.set(p.id, { ...b });
    }
    const beforeMin = adjusted.get("g1")!.minutes;
    const ctx: TeamContext = {
      players: [returner, guard],
      injuries: [inj],
      gameLogsByPlayer: logs,
    };
    const reasons = new Map<string, string[]>();
    const returnCtx = new Map();
    applyReturningNoHistory(ctx, baseStats, rates, adjusted, reasons, returnCtx);
    const afterMin = adjusted.get("g1")!.minutes;
    expect(afterMin).toBeLessThan(beforeMin);
    const drop = (beforeMin - afterMin) / beforeMin;
    expect(drop).toBeGreaterThanOrEqual(0.15);
    expect((reasons.get("g1") ?? []).some((r) => /Role risk: Ball may return/i.test(r))).toBe(
      true
    );
    const fakeLeg = {
      id: "1",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "g1",
      playerName: "Other Guard",
      headshotUrl: "",
      market: "pts" as const,
      line: 10,
      probability: 0.6,
      fairPrice: 1.5,
      takeAt: 1.62,
      starterEligible: true,
      tags: [],
      reasons: [{ type: "roleRisk" as const, text: "Role risk: Ball may return" }],
      roleMinutesDropPct: drop,
    };
    expect(legHasNegativeRoleRisk(fakeLeg)).toBe(true);
  });

  it("ESPN-only Q without playerId still triggers role risk on same-position teammates", () => {
    const returner: PlayerProfile = {
      id: "konan",
      name: "Yanic Konan Niederhauser",
      teamId: "12",
      teamName: "LA Clippers",
      position: "C",
      headshotUrl: "",
      seasonAvgMinutes: 0,
      gameLogs: [],
    };
    const lopez: PlayerProfile = {
      id: "3448",
      name: "Brook Lopez",
      teamId: "12",
      teamName: "LA Clippers",
      position: "C",
      headshotUrl: "",
      seasonAvgMinutes: 28,
      gameLogs: [
        log("1", 28, 12, "2026-11-25"),
        log("2", 30, 14, "2026-11-23"),
        log("3", 27, 11, "2026-11-21"),
        log("4", 29, 13, "2026-11-19"),
      ],
    };
    const inj: InjuryEntry = {
      playerName: "Yanic Konan Niederhauser",
      teamId: "12",
      teamName: "LA Clippers",
      gameId: "g",
      status: "Questionable",
      source: "ESPN",
      updatedAt: "",
    };
    expect(isNoHistoryReturnCandidate(returner, [inj]).active).toBe(true);

    const logs = new Map([
      [returner.id, returner.gameLogs],
      [lopez.id, lopez.gameLogs],
    ]);
    const rates = new Map();
    const adjusted = new Map();
    const baseStats = new Map();
    for (const p of [returner, lopez]) {
      const r = perMinuteRates(p.gameLogs);
      if (!r && p.id === returner.id) continue;
      if (r) rates.set(p.id, r);
      const b = projectBaseline(r ?? perMinuteRates(lopez.gameLogs)!, projectedMinutes(p.gameLogs));
      baseStats.set(p.id, b);
      adjusted.set(p.id, { ...b });
    }
    const ctx: TeamContext = {
      players: [returner, lopez],
      injuries: [inj],
      gameLogsByPlayer: logs,
    };
    const reasons = new Map<string, string[]>();
    applyReturningNoHistory(ctx, baseStats, rates, adjusted, reasons, new Map());
    expect(
      (reasons.get("3448") ?? []).some((r) => /Role risk: Niederhauser may return/i.test(r))
    ).toBe(true);
  });
});

describe("returningTeammateSampleNote", () => {
  it("flags thin samples and counts missed games", () => {
    expect(returningTeammateSampleNote(2)).toMatch(/Thin sample/i);
    expect(returningTeammateSampleNote(5)).toBe("5 games teammate missed");
  });
});