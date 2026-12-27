import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, PlayerGameLog, PlayerProfile, SlateGame } from "../lib/types";
import { projectBaseline, perMinuteRates } from "../lib/baseline";
import {
  applyTeamAbsenceProjection,
  detectEngineAbsenceSituations,
} from "../lib/absence-angle-engine";
import { passesAbsenceRotationGate, qualifiesStarter } from "../lib/starter-eligibility";
import {
  confirmedLineupMisses,
  projectTeamStarters,
  PROJECTED_STARTER_TAG,
  startedLastThreePlayed,
} from "../lib/projected-starters";

const FIX = path.join(import.meta.dirname, "fixtures/absence-2026-12-04");

type FixturePlayer = {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  position: string;
  logs: PlayerGameLog[];
};

const slate = JSON.parse(fs.readFileSync(path.join(FIX, "slate.json"), "utf8")) as SlateGame[];
const injuries = JSON.parse(fs.readFileSync(path.join(FIX, "injuries.json"), "utf8")) as InjuryEntry[];
const players = JSON.parse(fs.readFileSync(path.join(FIX, "players.json"), "utf8")) as FixturePlayer[];

function player(id: string): FixturePlayer {
  const row = players.find((p) => p.id === id);
  if (!row) throw new Error(`missing fixture player ${id}`);
  return row;
}

function logsByPlayer(): Map<string, PlayerGameLog[]> {
  return new Map(players.map((p) => [p.id, p.logs]));
}

function gameFor(teamId: string): SlateGame {
  const game = slate.find((g) => g.homeTeamId === teamId || g.awayTeamId === teamId);
  if (!game) throw new Error(`no slate game for ${teamId}`);
  return game;
}

function legFor(row: FixturePlayer, market: PickLeg["market"], line: number): PickLeg {
  const game = gameFor(row.teamId);
  const home = game.homeTeamId === row.teamId;
  return {
    id: `${row.id}-${market}-${line}`,
    gameId: game.id,
    team: row.teamName,
    opponent: home ? game.awayTeam : game.homeTeam,
    playerId: row.id,
    playerName: row.name,
    headshotUrl: "",
    market,
    line,
    probability: 0.55,
    fairPrice: 1.38,
    bestPrice: 1.9,
    takeAt: 1.5,
    projectedMinutes: 20,
    tags: [],
    reasons: [],
  };
}

const GIDDEY = "4871145";
const BUZELIS = "4711294";
const POWELL = "2595516";
const SCOOT = "4683678";
const LILLARD = "6606";
const NURKIC = "3102530";
const MARKKANEN = "4066336";
const JJJ = "4277961";
const JOHNSON = "4431786";
const SELLERS = "4898010";
const SHARPE = "4914336";
const WILSON = "5095151";

function log(partial: Partial<PlayerGameLog> & Pick<PlayerGameLog, "date" | "gameId">): PlayerGameLog {
  return {
    minutes: 32,
    pts: 18,
    reb: 5,
    ast: 4,
    threes: 1,
    teamId: "t",
    ...partial,
  };
}

describe("4 Dec absence rotation", () => {
  const logs = logsByPlayer();

  it("fails a thin recent sample and still counts a season-long absentee", () => {
    const thin = [
      log({ gameId: "a", date: "2026-12-01", minutes: 35, started: true }),
      log({ gameId: "b", date: "2026-11-28", minutes: 34, started: true }),
    ];
    const mates = [log({ gameId: "c", date: "2026-12-02", minutes: 30, teamId: "t" })];
    expect(passesAbsenceRotationGate(thin, { teamId: "t", teammateLogs: [mates] })).toBe(false);

    const twoRecentStrongSeason = [
      ...Array.from({ length: 7 }, (_, i) =>
        log({
          gameId: `s${i}`,
          date: `2026-11-${String(3 + i).padStart(2, "0")}`,
          minutes: 28,
          started: true,
          teamId: "t",
        })
      ),
      log({ gameId: "r1", date: "2026-11-28", minutes: 32, started: true, teamId: "t" }),
      log({ gameId: "r2", date: "2026-12-01", minutes: 30, started: true, teamId: "t" }),
    ];
    expect(
      passesAbsenceRotationGate(twoRecentStrongSeason, {
        teamId: "t",
        teammateLogs: [mates],
      })
    ).toBe(true);

    const seasonLong = Array.from({ length: 8 }, (_, i) =>
      log({
        gameId: `s${i}`,
        date: `2026-10-${String(22 + i).padStart(2, "0")}`,
        minutes: 32,
        started: true,
        teamId: "t",
      })
    );
    const teamNow = [
      log({ gameId: "now", date: "2026-12-02", minutes: 12, teamId: "t" }),
    ];
    expect(
      passesAbsenceRotationGate(seasonLong, { teamId: "t", teammateLogs: [teamNow] })
    ).toBe(true);

    const twoGameStar = [
      log({
        gameId: "k1",
        date: "2026-10-21",
        minutes: 24,
        started: true,
        teamId: "t",
      }),
      log({
        gameId: "k2",
        date: "2026-10-23",
        minutes: 28,
        started: true,
        teamId: "t",
      }),
    ];
    expect(
      passesAbsenceRotationGate(twoGameStar, { teamId: "t", teammateLogs: [teamNow] })
    ).toBe(true);
    expect(passesAbsenceRotationGate(player(JOHNSON).logs, { teamId: "14", teammateLogs: matesFor("14", JOHNSON) })).toBe(false);
    expect(passesAbsenceRotationGate(player(SELLERS).logs, { teamId: "4", teammateLogs: matesFor("4", SELLERS) })).toBe(false);
    expect(passesAbsenceRotationGate(player(SHARPE).logs, { teamId: "22", teammateLogs: matesFor("22", SHARPE) })).toBe(false);
    expect(passesAbsenceRotationGate(player(WILSON).logs, { teamId: "4", teammateLogs: matesFor("4", WILSON) })).toBe(
      true
    );
    expect(passesAbsenceRotationGate(player(POWELL).logs, { teamId: "4", teammateLogs: matesFor("4", POWELL) })).toBe(true);
    expect(passesAbsenceRotationGate(player(LILLARD).logs, { teamId: "22", teammateLogs: matesFor("22", LILLARD) })).toBe(true);
    expect(
      passesAbsenceRotationGate(player(MARKKANEN).logs, { teamId: "26", teammateLogs: matesFor("26", MARKKANEN) })
    ).toBe(true);
  });

  it("headlines the gate-passing absence from the real engine", () => {
    const focus = [GIDDEY, BUZELIS, SCOOT, NURKIC].map((id) => player(id));
    const picks = [
      legFor(focus[0]!, "ast", 10),
      legFor(focus[1]!, "pts", 20),
      legFor(focus[2]!, "ast", 5),
      legFor(focus[3]!, "ast", 7),
    ];
    const situations = detectEngineAbsenceSituations({
      injuries,
      picks,
      logsByPlayer: logs,
      slate,
      slateDate: "2026-12-04",
    });
    const text = situations
      .flatMap((s) => [s.headline, ...s.evidence])
      .join("\n");
    expect(text).not.toMatch(/Johnson|Sellers|Sharpe/i);
    const headline = (id: string, stat?: string) =>
      situations.find(
        (s) =>
          s.beneficiaryPlayerIds.includes(id) &&
          (stat == null ||
            s.markets?.includes(stat) ||
            s.headline.includes(` ${stat},`) ||
            s.headline.includes(` ${stat} and`) ||
            s.headline.includes(` ${stat} in`))
      )?.headline ?? "";
    expect(headline(GIDDEY, "ast")).toMatch(
      /Powell out → Giddey 12\.3 ast in 6 games without him \(vs 8\.0 avg\), 31 min/
    );
    expect(headline(BUZELIS)).toMatch(/Powell out → Buzelis .+ without him/);
    expect(headline(SCOOT)).toMatch(/Lillard out → Henderson .+ without him/);
    const nurkic = headline(NURKIC, "ast");
    expect(nurkic).not.toMatch(/11\.0 ast,.*\(season 11\.0\)/);
    if (nurkic) expect(nurkic).toMatch(/usage \d+\.\d+ \(season \d+\.\d+\)/);

    const profiles: PlayerProfile[] = players.map((p) => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      teamName: p.teamName,
      position: p.position,
      headshotUrl: "",
      seasonAvgMinutes: 24,
      gameLogs: p.logs,
    }));
    const adjusted = new Map();
    const rates = new Map();
    for (const id of [GIDDEY, BUZELIS, NURKIC]) {
      const rate = perMinuteRates(player(id).logs);
      expect(rate).toBeTruthy();
      rates.set(id, rate!);
      adjusted.set(id, projectBaseline(rate!, 24));
    }
    const beforeGiddey = adjusted.get(GIDDEY)!.ast;
    const beforeBuzelisMin = adjusted.get(BUZELIS)!.minutes;
    const beforeNurkic = adjusted.get(NURKIC)!.ast;
    const meta = applyTeamAbsenceProjection({
      players: profiles,
      injuries,
      gameLogsByPlayer: logs,
      adjusted,
      rates,
      reasons: new Map(),
      slateDate: "2026-12-04",
    });
    expect(meta.get(GIDDEY)?.absentLabel).toBe("Powell");
    expect(meta.get(GIDDEY)?.reasonSnippet).toMatch(/Powell out → Giddey/);
    expect(meta.get(BUZELIS)?.absentLabel).toBe("Powell");
    expect(meta.get(BUZELIS)?.reasonSnippet).toMatch(/Powell out → Buzelis/);
    expect(meta.get(NURKIC)?.reasonSnippet).toMatch(/Markkanen|Jackson|Sharpe/);
    expect(adjusted.get(GIDDEY)!.ast).not.toBe(beforeGiddey);
    expect(adjusted.get(BUZELIS)!.minutes).toBeGreaterThan(beforeBuzelisMin);
    expect(adjusted.get(NURKIC)!.ast).toBe(beforeNurkic);

    expect(situations.filter((s) => s.beneficiaryPlayerIds.includes(NURKIC))).toEqual([]);
  });

  it("002e1ca stale-lineup: Bulls unknown when flagged boxscore predates latest team game", () => {
    const bulls = players.filter((p) => p.teamId === "4");
    const projected = projectTeamStarters({
      teamId: "4",
      players: bulls.map((p) => ({ id: p.id, logs: p.logs })),
      injuries: injuries.filter((i) => i.teamId === "4"),
    });
    expect(startedLastThreePlayed(player(GIDDEY).logs)).toBe(true);
    expect(projected.source).toBe("unknown");
    expect(projected.playerIds).toEqual([]);
  });

  it("002e1ca stale-lineup: Jazz unknown on fixture; synthetic roster still replaces Out starter", () => {
    const jazz = players.filter((p) => p.teamId === "26");
    const projected = projectTeamStarters({
      teamId: "26",
      players: jazz.map((p) => ({ id: p.id, logs: p.logs })),
      injuries: injuries.filter((i) => i.teamId === "26"),
    });
    expect(projected.source).toBe("unknown");
    expect(projected.playerIds).toEqual([]);
    const nurkicLogs = player(NURKIC).logs;
    expect(qualifiesStarter(nurkicLogs, 20, { inLineup: true, source: "boxscore" })).toBe(true);
    expect(qualifiesStarter(nurkicLogs, 20)).toBe(false);

    const disagreed = projectTeamStarters({
      teamId: "26",
      players: jazz.map((p) => ({ id: p.id, logs: p.logs })),
      injuries: injuries.filter((i) => i.teamId === "26"),
      depthChartStarterIds: ["not-a-starter", "also-not"],
    });
    expect(disagreed.source).toBe("unknown");
    expect(disagreed.playerIds).toEqual([]);

    const starter = (id: string, gameId: string, date: string): PlayerGameLog =>
      log({ gameId, date, minutes: 30, started: true, teamId: "x" });
    const roster = ["A", "B", "C", "D", "E", "F"].map((id) => ({
      id,
      logs: [
        ...(id === "F" ? [] : [starter(id, "latest", "2026-12-01")]),
        ...(id === "E" ? [] : [starter(id, "prior", "2026-11-20")]),
      ],
    }));
    const replaced = projectTeamStarters({
      teamId: "x",
      players: roster,
      injuries: [
        {
          playerId: "E",
          playerName: "E Out",
          teamId: "x",
          teamName: "X",
          gameId: "g",
          status: "Out",
          source: "espn",
          updatedAt: "2026-12-03T00:00:00Z",
        },
      ],
    });
    expect(replaced.playerIds).toContain("F");
    expect(replaced.playerIds).not.toContain("E");
    expect(replaced.playerIds).toEqual(expect.arrayContaining(["A", "B", "C", "D"]));
  });

  it("raises an admin alert when a card leg is missing from the confirmed five", () => {
    const leg = legFor(player(NURKIC), "ast", 7);
    leg.tags = [PROJECTED_STARTER_TAG];
    leg.starter = true;
    const alerts = confirmedLineupMisses(
      [leg],
      new Map([["26", new Set(["someone-else", "and-four-more"])]]),
      new Map([[NURKIC, "26"]])
    );
    expect(alerts.join(" ")).toMatch(/Nurkic/);
    expect(alerts.join(" ")).toMatch(/not in/);
    expect(leg.adminNotes?.some((n) => /not in/.test(n))).toBe(true);
  });
});

function matesFor(teamId: string, selfId: string): PlayerGameLog[][] {
  return players
    .filter((p) => p.teamId === teamId && p.id !== selfId && p.logs.length)
    .map((p) => p.logs);
}
