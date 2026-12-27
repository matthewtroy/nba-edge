import type { GameLogCacheFile } from "./game-log-cache.js";
import { fetchScoreboard, fetchSummary } from "../scripts/fetch/espn.js";
import { parseBoxscorePlayerLogs } from "../scripts/espn-parse.js";
import { dedupePlayerGameLogsByGameId } from "./game-log-normalize.js";
import { mergePlayerGameLogsPreferEspn } from "./baseline.js";
import { mapPool } from "../scripts/lib/concurrency.js";
import { NBA_SEASON_OPENING_UTC } from "./pricing-config.js";

type FinalGame = {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
};

function finalEventsOnDate(raw: unknown): FinalGame[] {
  const data = raw as {
    events?: {
      id: string;
      date: string;
      status?: { type?: { state?: string; name?: string } };
      competitions?: {
        competitors?: { homeAway: string; team?: { id: string } }[];
      }[];
    }[];
  };
  const out: FinalGame[] = [];
  for (const ev of data.events ?? []) {
    const state = ev.status?.type?.state ?? "";
    const name = (ev.status?.type?.name ?? "").toLowerCase();
    if (state !== "post" && !name.includes("final")) continue;
    const comp = ev.competitions?.[0];
    const home = comp?.competitors?.find((c) => c.homeAway === "home")?.team?.id;
    const away = comp?.competitors?.find((c) => c.homeAway === "away")?.team?.id;
    if (!home || !away) continue;
    out.push({
      id: ev.id,
      date: ev.date?.slice(0, 10) ?? "",
      homeTeamId: home,
      awayTeamId: away,
    });
  }
  return out;
}

/**
 * Re-apply ESPN boxscore starter flags for recent finals (fixes merges that dropped `started`).
 */
export async function repairStartedFlagsFromRecentFinals(
  logCache: GameLogCacheFile,
  opts: { days?: number; until?: Date; concurrency?: number } = {}
): Promise<{ gamesChecked: number; rowsTouched: number }> {
  const days = opts.days ?? 35;
  const until = opts.until ?? new Date();
  const concurrency = opts.concurrency ?? 2;
  const games = new Map<string, FinalGame>();
  for (let i = 0; i < days; i++) {
    const d = new Date(until.getTime() - i * 86400000);
    try {
      const board = await fetchScoreboard(d);
      for (const g of finalEventsOnDate(board)) {
        if (g.date >= NBA_SEASON_OPENING_UTC) games.set(g.id, g);
      }
    } catch {
      /* per-day */
    }
  }
  let rowsTouched = 0;
  const list = [...games.values()];
  await mapPool(list, concurrency, async (game) => {
    try {
      const summary = await fetchSummary(game.id);
      const plays = (summary as { plays?: unknown }).plays;
      const rows = parseBoxscorePlayerLogs(summary, plays, {
        gameId: game.id,
        date: game.date,
        homeTeamId: game.homeTeamId,
        awayTeamId: game.awayTeamId,
      });
      for (const { playerId, log: row } of rows) {
        if (row.started !== true && row.started !== false) continue;
        const entry = logCache[playerId];
        if (!entry) continue;
        const idx = entry.logs.findIndex((l) => l.gameId === game.id);
        if (idx < 0) continue;
        const existing = entry.logs[idx]!;
        if (existing.started === row.started) continue;
        entry.logs[idx] = mergePlayerGameLogsPreferEspn([
          { ...existing, started: row.started, source: existing.source ?? "espn" },
          { ...row, source: "boxscore" as const },
        ])[0]!;
        entry.logs = dedupePlayerGameLogsByGameId(entry.logs);
        rowsTouched += 1;
      }
    } catch {
      /* per game */
    }
  });
  return { gamesChecked: list.length, rowsTouched };
}