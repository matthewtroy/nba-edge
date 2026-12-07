import { execFileSync } from "child_process";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildLegsForPlayer } from "../lib/pricing";
import { dedupePlayerGameLogsByGameId, normalizeLogsForPlayer } from "../lib/game-log-normalize";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import {
  playersWithDuplicateGameLogIds,
  runPrePublishAudit,
} from "../lib/pre-publish-audit";
import { compactLastTenBoxScores } from "../lib/leg-sheet-stats";
import type { PlayerGameLog, SlateGame } from "../lib/types";
import { reweightedLogsForPlayer, type PlayerReturnContext } from "../lib/returning-teammate";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-08";
const FEARS_ID = "5144091";
const QUEEN_ID = "4869780";

function loadFromDataBranch(rel: string): string {
  return execFileSync("git", ["show", `origin/data:public/data/${rel}`], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function uniqueBoxDatesFromLegs(
  legs: ReturnType<typeof buildLegsForPlayer>
): string[] {
  const leg = legs.find((l) => l.market === "pts" && l.line === 15);
  const boxes = leg?.lastTenBoxScores ?? [];
  return boxes.map((b) => b.date);
}

describe("dedupePlayerGameLogsByGameId", () => {
  it("collapses duplicate gameId, preferring boxscore", () => {
    const logs: PlayerGameLog[] = [
      {
        gameId: "401",
        date: "2026-11-29",
        minutes: 30,
        pts: 10,
        reb: 5,
        ast: 3,
        threes: 1,
        source: "espn",
      },
      {
        gameId: "401",
        date: "2026-11-29",
        minutes: 30,
        pts: 11,
        reb: 6,
        ast: 4,
        threes: 1,
        source: "boxscore",
      },
    ];
    const out = dedupePlayerGameLogsByGameId(logs);
    expect(out).toHaveLength(1);
    expect(out[0]?.source).toBe("boxscore");
    expect(out[0]?.reb).toBe(6);
  });

  it("normalizeLogsForPlayer always dedupes", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "g1", date: "2026-11-20", minutes: 30, pts: 10, reb: 5, ast: 3, threes: 1 },
      { gameId: "g1", date: "2026-11-20", minutes: 30, pts: 10, reb: 5, ast: 3, threes: 1 },
    ];
    expect(normalizeLogsForPlayer(logs)).toHaveLength(1);
  });
});

describe("display stats vs teammate reweight", () => {
  it("buildLegsForPlayer keeps unique last-ten rows when returnContext reweights", () => {
    const logs: PlayerGameLog[] = [0, 1, 2, 3, 4].map((i) => ({
      gameId: `g${i}`,
      date: `2026-11-${String(20 - i).padStart(2, "0")}`,
      minutes: 34,
      pts: 20,
      reb: 5,
      ast: 4,
      threes: 2,
    }));
    const returningIds = new Set(["g0", "g1", "g2"]);
    const returnContext: PlayerReturnContext = {
      effects: [],
      towardWithBlend: 0.4,
      returningPlayedGameIds: [returningIds],
    };
    const reweighted = reweightedLogsForPlayer(logs, [returningIds], 0.4);
    expect(reweighted.length).toBeGreaterThan(logs.length);

    const legs = buildLegsForPlayer({
      gameId: "slate",
      team: "Pelicans",
      opponent: "Lakers",
      playerId: FEARS_ID,
      playerName: "Test",
      headshotUrl: "",
      stats: { pts: 20, reb: 6, ast: 5, threes: 2, minutes: 34 },
      logs: reweighted,
      reasons: [],
      tags: [],
      flags: { projectedMinutes: 34 },
      minEdge: 1.08,
      returnContext,
    });
    const boxes = legs.find((l) => l.market === "pts")?.lastTenBoxScores ?? [];
    const dates = boxes.map((b) => b.date);
    expect(dates.length).toBe(new Set(dates).size);
    expect(boxes.length).toBeLessThanOrEqual(10);
  });
});

describe("pre-publish audit game_log_dedupe", () => {
  it("flags red when logsByPlayer has duplicate gameIds", () => {
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      [
        "p1",
        [
          { gameId: "1", date: "2026-11-20", minutes: 30, pts: 10, reb: 5, ast: 3, threes: 1 },
          { gameId: "1", date: "2026-11-20", minutes: 30, pts: 10, reb: 5, ast: 3, threes: 1 },
        ],
      ],
    ]);
    expect(playersWithDuplicateGameLogIds(logsByPlayer)).toEqual({
      players: 1,
      extraRows: 1,
    });
    const slate: SlateGame[] = [];
    const report = runPrePublishAudit({
      now: new Date("2026-12-08T08:00:00.000Z"),
      slateDate: SLATE_DATE,
      slate,
      picks: [],
      multis: [],
      notBuilt: [],
      injuries: [],
      meta: { lastUpdated: "t", sources: {} },
      logsByPlayer,
    });
    const check = report.checks.find((c) => c.id === "game_log_dedupe");
    expect(check?.severity).toBe("red");
    expect(report.ciLines.some((l) => l.includes("game_log_dedupe"))).toBe(true);
  });
});

describe("2026-12-08 Pelicans leg sheet (origin/data cache)", () => {
  it("Fears and Queen last-ten box rows are unique games from data-branch cache", () => {
    const cache = JSON.parse(loadFromDataBranch("game-log-cache.json")) as GameLogCacheFile;
    const fearsLogs = normalizeLogsForPlayer(cache[FEARS_ID]?.logs ?? []);
    const queenLogs = normalizeLogsForPlayer(cache[QUEEN_ID]?.logs ?? []);
    expect(playersWithDuplicateGameLogIds(new Map([[FEARS_ID, fearsLogs]])).players).toBe(0);
    expect(playersWithDuplicateGameLogIds(new Map([[QUEEN_ID, queenLogs]])).players).toBe(0);

    const fearsBoxes = compactLastTenBoxScores(fearsLogs);
    const queenBoxes = compactLastTenBoxScores(queenLogs);
    expect(fearsBoxes.map((b) => b.date).length).toBe(new Set(fearsBoxes.map((b) => b.date)).size);
    expect(queenBoxes.map((b) => b.date).length).toBe(new Set(queenBoxes.map((b) => b.date)).size);

    const build = (logs: PlayerGameLog[], playerId: string, name: string) =>
      buildLegsForPlayer({
        gameId: "401",
        team: "New Orleans Pelicans",
        opponent: "SAS",
        playerId,
        playerName: name,
        headshotUrl: "",
        stats: { pts: 14, reb: 7, ast: 4, threes: 1, minutes: 32 },
        logs,
        reasons: [],
        tags: [],
        flags: { projectedMinutes: 32 },
        minEdge: 1.08,
        returnContext: {
          effects: [{ returningId: "x", returningName: "Z", pPlay: 0.8, shareWithout: 0.6 }],
          towardWithBlend: 0.35,
          returningPlayedGameIds: [new Set(logs.slice(0, 4).map((g) => g.gameId))],
        },
      });

    const fearsDates = uniqueBoxDatesFromLegs(build(fearsLogs, FEARS_ID, "Jeremiah Fears"));
    expect(fearsDates.length).toBe(new Set(fearsDates).size);

    const queenLegs = build(queenLogs, QUEEN_ID, "Derik Queen");
    const reb7 = queenLegs.find((l) => l.market === "reb" && l.line === 7);
    const hits = reb7?.recentTenVsLine?.filter((x) => x === "hit").length ?? 0;
    const uniqueGames = new Set(reb7?.lastTenBoxScores?.map((b) => b.date) ?? []).size;
    expect(reb7?.lastTenBoxScores?.length).toBe(uniqueGames);
    expect(hits).toBeLessThanOrEqual(uniqueGames);
  });
});