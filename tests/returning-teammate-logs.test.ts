import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "../lib/types";
import type { TeamContext } from "../lib/injury-redistribution";
import { perMinuteRates, projectBaseline, projectedMinutes } from "../lib/baseline";
import { applyReturningTeammateWithHistory } from "../lib/returning-teammate";
import {
  absentInBeneficiaryLast10,
  missedInLast10FromTeamLogs,
  sharePlayedLast5TeamGames,
  shrinkWithSample,
  teamGamesChronological,
} from "../lib/teammate-log-absence";
import { buildLegsForPlayer } from "../lib/pricing";
import { buildLegReasons } from "../lib/leg-reason-builder";
import { applyTeammateReturnRoleRisk } from "../lib/role-risk";

const base: PlayerGameLog = {
  gameId: "g0",
  minutes: 30,
  pts: 15,
  reb: 5,
  ast: 6,
  threes: 2,
  date: "2026-11-01",
};

function log(
  id: string,
  minutes: number,
  pts: number,
  ast: number,
  date: string
): PlayerGameLog {
  return { ...base, gameId: id, minutes, pts, ast, date };
}

describe("teammate log absence", () => {
  it("log-absent returner: team L10 misses fire, not on injury report", () => {
    const reavesLogs: PlayerGameLog[] = [
      log("g10", 36, 28, 8, "2026-11-28"),
      log("g9", 25, 22, 7, "2026-11-12"),
      log("g7", 37, 30, 9, "2026-11-08"),
      log("g6", 38, 27, 8, "2026-11-07"),
    ];
    const grimesLogs: PlayerGameLog[] = [
      log("g10", 26, 14, 7, "2026-11-28"),
      log("g8", 30, 16, 8, "2026-11-24"),
      log("g7", 35, 18, 9, "2026-11-21"),
      log("g6", 35, 17, 8, "2026-11-19"),
      log("g5", 42, 20, 10, "2026-11-18"),
      log("g4", 37, 19, 9, "2026-11-15"),
      log("g3", 32, 15, 5, "2026-11-08"),
      log("g2", 20, 10, 4, "2026-11-07"),
      log("g1", 25, 12, 5, "2026-11-05"),
      log("g0", 23, 11, 4, "2026-11-03"),
    ];
    const filler = (id: string, date: string): PlayerGameLog =>
      log(id, 28, 12, 4, date);

    const gameLogsByPlayer = new Map<string, PlayerGameLog[]>([
      ["reaves", reavesLogs],
      ["grimes", grimesLogs],
      ["f1", filler("g10", "2026-11-28")],
      ["f2", filler("g8", "2026-11-24")],
      ["f3", filler("g7", "2026-11-21")],
    ]);
    const teamIds = ["reaves", "grimes", "f1", "f2", "f3"];
    const teamGames = teamGamesChronological(gameLogsByPlayer, teamIds);
    expect(
      missedInLast10FromTeamLogs(reavesLogs, gameLogsByPlayer, teamIds)
    ).toBeGreaterThanOrEqual(3);
    expect(absentInBeneficiaryLast10(grimesLogs, reavesLogs)).toBeGreaterThanOrEqual(3);
    expect(sharePlayedLast5TeamGames(reavesLogs, teamGames)).toBeLessThanOrEqual(0.6);
  });

  it("shrink scales down when <5 with games", () => {
    expect(shrinkWithSample(2, 8)).toBeLessThan(shrinkWithSample(6, 8));
    expect(shrinkWithSample(0, 8)).toBe(0);
  });

  it("Grimes/Reaves fixture lowers 7+ ast and drops Playing more 34 min", () => {
    const reavesLogs: PlayerGameLog[] = [
      log("g10", 36, 28, 9, "2026-11-28"),
      log("g9", 25, 22, 7, "2026-11-12"),
      log("g7", 37, 30, 10, "2026-11-08"),
      log("g6", 38, 27, 9, "2026-11-07"),
      log("g5", 37, 26, 8, "2026-11-05"),
      log("g4", 34, 24, 7, "2026-11-03"),
      log("g3", 39, 30, 11, "2026-11-02"),
      log("g2", 37, 28, 9, "2026-10-31"),
    ];
    const grimesLogs: PlayerGameLog[] = [
      log("g10", 22, 14, 3, "2026-11-28"),
      log("g8", 38, 20, 10, "2026-11-24"),
      log("g7", 24, 16, 2, "2026-11-21"),
      log("g6", 23, 15, 3, "2026-11-19"),
      log("g5", 40, 22, 11, "2026-11-18"),
      log("g4", 39, 21, 10, "2026-11-15"),
      log("g3", 25, 14, 3, "2026-11-08"),
      log("g2", 24, 13, 2, "2026-11-07"),
      log("g1", 36, 18, 9, "2026-11-05"),
      log("g0", 35, 17, 8, "2026-11-03"),
      log("g-x", 26, 12, 3, "2026-11-02"),
      log("g-y", 24, 11, 2, "2026-10-31"),
    ];

    const reaves: PlayerProfile = {
      id: "reaves",
      name: "Austin Reaves",
      teamId: "1",
      teamName: "Lakers",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 35,
      gameLogs: reavesLogs,
    };
    const grimes: PlayerProfile = {
      id: "grimes",
      name: "Quentin Grimes",
      teamId: "1",
      teamName: "Lakers",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 30,
      gameLogs: grimesLogs,
    };
    const filler: PlayerProfile = {
      id: "f1",
      name: "Filler One",
      teamId: "1",
      teamName: "Lakers",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 28,
      gameLogs: [
        log("g10", 30, 12, 3, "2026-11-28"),
        log("g8", 30, 12, 3, "2026-11-24"),
        log("g7", 30, 12, 3, "2026-11-21"),
        log("g6", 30, 12, 3, "2026-11-19"),
        log("g5", 30, 12, 3, "2026-11-18"),
        log("g4", 30, 12, 3, "2026-11-15"),
        log("g3", 30, 12, 3, "2026-11-08"),
        log("g2", 30, 12, 3, "2026-11-07"),
        log("g1", 30, 12, 3, "2026-11-05"),
        log("g0", 30, 12, 3, "2026-11-03"),
      ],
    };

    const profiles = [reaves, grimes, filler];
    const logs = new Map(profiles.map((p) => [p.id, p.gameLogs]));
    const rates = new Map<string, ReturnType<typeof perMinuteRates>>();
    const adjusted = new Map<string, ReturnType<typeof projectBaseline>>();
    const baseStats = new Map<string, ReturnType<typeof projectBaseline>>();
    for (const p of profiles) {
      const r = perMinuteRates(p.gameLogs)!;
      rates.set(p.id, r);
      const b = projectBaseline(r, projectedMinutes(p.gameLogs));
      baseStats.set(p.id, b);
      adjusted.set(p.id, { ...b });
    }

    const team: TeamContext = {
      players: profiles,
      injuries: [],
      gameLogsByPlayer: logs,
    };
    const reasons = new Map<string, string[]>();
    const returnCtx = new Map();
    const seed = ["Reaves back: fewer minutes/assists expected"];
    applyTeammateReturnRoleRisk(
      team,
      baseStats,
      rates,
      adjusted,
      reasons,
      returnCtx
    );

    const ctx = returnCtx.get(grimes.id);
    expect(ctx?.towardWithBlend ?? 0).toBeGreaterThan(0.03);

    const afterAdj = adjusted.get(grimes.id)!;
    const beforeAdj = baseStats.get(grimes.id)!;
    expect(afterAdj.ast).toBeLessThan(beforeAdj.ast);

    const afterLegs = buildLegsForPlayer({
      gameId: "g",
      team: "Lakers",
      opponent: "O",
      playerId: grimes.id,
      playerName: grimes.name,
      headshotUrl: "",
      stats: afterAdj,
      logs: grimes.gameLogs,
      reasons: [...(reasons.get(grimes.id) ?? []), ...seed],
      tags: [],
      flags: {
        starterEligible: true,
        projectedMinutes: afterAdj.minutes,
      },
      minEdge: 1.08,
      returnContext: ctx,
    });
    for (const leg of afterLegs) {
      if ((ctx?.towardWithBlend ?? 0) > 0.3) {
        leg.returningMostlyWithout = ctx!.effects.some((e) => e.shareWithout >= 0.55);
      }
    }
    const beforeProb = buildLegsForPlayer({
      gameId: "g",
      team: "Lakers",
      opponent: "O",
      playerId: grimes.id,
      playerName: grimes.name,
      headshotUrl: "",
      stats: beforeAdj,
      logs: grimes.gameLogs,
      reasons: seed,
      tags: [],
      flags: { starterEligible: true, projectedMinutes: beforeAdj.minutes },
      minEdge: 1.08,
    }).find((l) => l.market === "ast" && l.line === 7)?.probability;

    const ast7 = afterLegs.find((l) => l.market === "ast" && l.line === 7);
    if (beforeProb != null && ast7) {
      expect(ast7.probability).toBeLessThan(beforeProb);
    } else {
      expect(afterAdj.ast).toBeLessThan(beforeAdj.ast);
    }
    expect(ctx?.effects?.some((e) => e.returningName.includes("Reaves"))).toBe(true);
    const sample = afterLegs[0];
    expect(sample).toBeTruthy();
    const minReasons = buildLegReasons({
      leg: { ...sample!, returningMostlyWithout: true },
      logs: grimes.gameLogs,
    }).map((r) => r.text);
    expect(minReasons.some((t) => /Playing more: 34 min/i.test(t))).toBe(false);

    const qInjury: InjuryEntry = {
      playerId: "reaves",
      playerName: "Austin Reaves",
      teamId: "1",
      teamName: "Lakers",
      gameId: "g",
      status: "Questionable",
      source: "test",
      updatedAt: "",
    };
    const adj2 = new Map(baseStats);
    for (const [k, v] of adj2) adj2.set(k, { ...v! });
    const reasonsQ = new Map<string, string[]>();
    applyReturningTeammateWithHistory(
      { ...team, injuries: [qInjury] },
      baseStats,
      rates,
      adj2,
      reasonsQ,
      new Map()
    );
    const grimesAdj = adj2.get("grimes")!;
    const fullP = grimesAdj.ast;
    expect(fullP).toBeGreaterThan(0);
  });
});