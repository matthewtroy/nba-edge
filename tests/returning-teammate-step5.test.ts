import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "../lib/types";
import type { TeamContext } from "../lib/injury-redistribution";
import { perMinuteRates, projectBaseline, projectedMinutes } from "../lib/baseline";
import {
  applyReturningNoHistory,
  applyReturningTeammateWithHistory,
  reweightedLogsForPlayer,
} from "../lib/returning-teammate";
import {
  contradictedStatAdjustment,
  avgStatLine,
} from "../lib/returning-teammate-evidence";

const base: PlayerGameLog = {
  gameId: "g0",
  minutes: 30,
  pts: 15,
  reb: 5,
  ast: 4,
  threes: 1,
  fga: 12,
  date: "2026-11-01",
};

function log(
  id: string,
  minutes: number,
  pts: number,
  date: string,
  extras?: Partial<PlayerGameLog>
): PlayerGameLog {
  return { ...base, gameId: id, minutes, pts, date, ...extras };
}

function buildTeam(
  star: PlayerProfile,
  mates: PlayerProfile[],
  injury: InjuryEntry
): {
  team: TeamContext;
  rates: Map<string, ReturnType<typeof perMinuteRates>>;
  adjusted: Map<string, ReturnType<typeof projectBaseline>>;
  baseStats: Map<string, ReturnType<typeof projectBaseline>>;
} {
  const logs = new Map<string, PlayerGameLog[]>();
  for (const p of [star, ...mates]) logs.set(p.id, p.gameLogs);
  const rates = new Map<string, ReturnType<typeof perMinuteRates>>();
  const adjusted = new Map<string, ReturnType<typeof projectBaseline>>();
  const baseStats = new Map<string, ReturnType<typeof projectBaseline>>();
  for (const p of [star, ...mates]) {
    const r = perMinuteRates(p.gameLogs);
    if (!r) continue;
    rates.set(p.id, r);
    const b = projectBaseline(r, projectedMinutes(p.gameLogs));
    baseStats.set(p.id, b);
    adjusted.set(p.id, { ...b });
  }
  return {
    team: {
      players: [star, ...mates],
      injuries: [injury],
      gameLogsByPlayer: logs,
    },
    rates,
    adjusted,
    baseStats,
  };
}

describe("step5 returning teammate evidence", () => {
  it("contradicting record: no pts boost when beneficiary scores more with returner", () => {
    const withGames = [log("a", 32, 22, "2026-11-20"), log("b", 33, 21, "2026-11-18")];
    const withoutGames = [log("c", 30, 14, "2026-11-26"), log("d", 31, 13, "2026-11-24")];
    const w = avgStatLine(withGames);
    const wo = avgStatLine(withoutGames);
    expect(w.pts).toBeGreaterThan(wo.pts);
    expect(contradictedStatAdjustment(0.4, "pts", w, wo, w.pts - wo.pts)).toBe(false);
    expect(contradictedStatAdjustment(0.4, "pts", w, wo, -(w.pts - wo.pts))).toBe(true);
  });

  it("small sample: thin note and capped adjustment", () => {
    const starLogs = [
      log("e", 0, 0, "2026-11-27"),
      log("f", 0, 0, "2026-11-26"),
      log("g", 0, 0, "2026-11-25"),
      log("h", 0, 0, "2026-11-24"),
      log("i", 0, 0, "2026-11-23"),
      log("a", 33, 22, "2026-11-18"),
      log("b", 33, 21, "2026-11-17"),
      log("c", 33, 23, "2026-11-16"),
      log("d", 33, 22, "2026-11-15"),
    ];
    const wingLogs = [
      log("e", 32, 22, "2026-11-27"),
      log("f", 33, 21, "2026-11-26"),
      log("g", 32, 23, "2026-11-25"),
      log("h", 33, 20, "2026-11-24"),
      log("i", 32, 22, "2026-11-23"),
      log("a", 30, 9, "2026-11-18"),
      log("b", 31, 8, "2026-11-17"),
    ];
    const injury: InjuryEntry = {
      playerId: "s1",
      playerName: "Star One",
      teamId: "t",
      teamName: "T",
      gameId: "g",
      status: "Probable",
      source: "test",
      updatedAt: "",
    };
    const star: PlayerProfile = {
      id: "s1",
      name: "Star One",
      teamId: "t",
      teamName: "T",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 33,
      gameLogs: starLogs,
    };
    const wing: PlayerProfile = {
      id: "b1",
      name: "Wing One",
      teamId: "t",
      teamName: "T",
      position: "F",
      headshotUrl: "",
      seasonAvgMinutes: 30,
      gameLogs: wingLogs,
    };
    const { team, rates, adjusted, baseStats } = buildTeam(star, [wing], injury);
    const reasons = new Map<string, string[]>();
    applyReturningTeammateWithHistory(
      team,
      baseStats,
      rates,
      adjusted,
      reasons,
      new Map()
    );
    const drop = baseStats.get("b1")!.pts - adjusted.get("b1")!.pts;
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(2.5);
    expect((reasons.get("b1") ?? []).some((r) => /Thin sample/i.test(r))).toBe(true);
  });

  it("star return: downweights games without star in model log reweight", () => {
    const ids = new Set(["with1", "with2"]);
    const logs = [
      log("wo1", 32, 20, "2026-11-28"),
      log("wo2", 31, 19, "2026-11-27"),
      log("with1", 28, 12, "2026-11-20"),
      log("with2", 27, 11, "2026-11-18"),
    ];
    const blended = reweightedLogsForPlayer(logs, [ids], 0.45);
    const withoutCount = blended.filter((g) => !ids.has(g.gameId)).length;
    const withCount = blended.filter((g) => ids.has(g.gameId)).length;
    expect(withoutCount).toBeLessThan(logs.filter((g) => !ids.has(g.gameId)).length);
    expect(withCount).toBeGreaterThan(2);
  });

  it("long absence: missed games on negative copy; split minutes between two absorbers", () => {
    const starLogs = Array.from({ length: 8 }, (_, i) =>
      log(`out${i}`, 0, 0, `2026-11-${27 - i}`)
    );
    const guardA: PlayerGameLog[] = [
      log("g1", 34, 20, "2026-11-28"),
      log("g2", 33, 19, "2026-11-26"),
      log("g3", 32, 18, "2026-11-24"),
      log("g4", 31, 17, "2026-11-22"),
    ];
    const guardB: PlayerGameLog[] = [
      log("g1", 28, 12, "2026-11-28"),
      log("g2", 27, 11, "2026-11-26"),
      log("g3", 29, 13, "2026-11-24"),
      log("g4", 28, 12, "2026-11-22"),
    ];
    const returner: PlayerProfile = {
      id: "r1",
      name: "Returner Zero",
      teamId: "t",
      teamName: "T",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 0,
      gameLogs: [
        { ...base, gameId: "old", minutes: 30, date: "2025-03-01" },
        ...starLogs,
      ],
    };
    const a: PlayerProfile = {
      id: "a1",
      name: "Guard A",
      teamId: "t",
      teamName: "T",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 32,
      gameLogs: guardA,
    };
    const b: PlayerProfile = {
      id: "a2",
      name: "Guard B",
      teamId: "t",
      teamName: "T",
      position: "G",
      headshotUrl: "",
      seasonAvgMinutes: 28,
      gameLogs: guardB,
    };
    const inj: InjuryEntry = {
      playerId: "r1",
      playerName: "Returner Zero",
      teamId: "t",
      teamName: "T",
      gameId: "g",
      status: "Questionable",
      source: "test",
      updatedAt: "",
    };
    const { team, rates, adjusted, baseStats } = buildTeam(returner, [a, b], inj);
    const reasons = new Map<string, string[]>();
    applyReturningNoHistory(team, baseStats, rates, adjusted, reasons, new Map());
    const dropA = baseStats.get("a1")!.minutes - adjusted.get("a1")!.minutes;
    const dropB = baseStats.get("a2")!.minutes - adjusted.get("a2")!.minutes;
    expect(dropA).toBeGreaterThan(0);
    expect(dropB).toBeGreaterThan(0);
    expect(Math.abs(dropA - dropB)).toBeLessThan(dropA + dropB);
  });
});