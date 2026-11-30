import type { SlateGame } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import { gamesOnSlateDate, slateYmdToUtcDate } from "./backfill-history-run.js";
import {
  createB2bScoreboardParser,
  dateFromYyyymmddEt,
  formatYyyymmddInZone,
  previousEtYyyymmdd,
} from "../scripts/espn-parse.js";
import { buildOddsMapFromDateArchives } from "./history-odds-from-archive.js";
import { writeHistoryOddsMap, historyOddsExists } from "./history-odds-map.js";
import { listHistoricalArchiveEventIds } from "./odds-archive.js";
import { readHistorySlate, writeHistorySlate } from "./history-slate.js";
import { countPricedKeys } from "./history-odds-merge.js";

export type HistoryBuildDayReport = {
  date: string;
  archives: number;
  slateGames: number;
  pricedKeys: number;
  wroteOdds: boolean;
  skippedExisting?: boolean;
};

export type HistoryBuildReport = {
  from: string;
  to: string;
  days: HistoryBuildDayReport[];
};

export function buildHistoryOddsForDate(
  dataRoot: string,
  slateYmd: string,
  input?: { games?: SlateGame[]; force?: boolean }
): HistoryBuildDayReport {
  const archives = listHistoricalArchiveEventIds(dataRoot, slateYmd).length;
  const games = input?.games ?? readHistorySlate(dataRoot, slateYmd) ?? [];
  if (input?.games?.length) writeHistorySlate(dataRoot, slateYmd, input.games);

  if (!archives) {
    return {
      date: slateYmd,
      archives: 0,
      slateGames: games.length,
      pricedKeys: 0,
      wroteOdds: false,
    };
  }

  if (historyOddsExists(dataRoot, slateYmd) && !input?.force) {
    return {
      date: slateYmd,
      archives,
      slateGames: games.length,
      pricedKeys: 0,
      wroteOdds: false,
      skippedExisting: true,
    };
  }

  const combined = buildOddsMapFromDateArchives(dataRoot, slateYmd);
  const pricedKeys = countPricedKeys(combined);
  if (combined.size > 0) {
    writeHistoryOddsMap(dataRoot, slateYmd, combined);
  }
  return {
    date: slateYmd,
    archives,
    slateGames: games.length,
    pricedKeys,
    wroteOdds: combined.size > 0,
  };
}

const ET = "America/New_York";

export async function loadEspnSlateGames(
  slateYmd: string,
  fetchScoreboard: (d: Date) => Promise<unknown>
): Promise<SlateGame[]> {
  const b2b = createB2bScoreboardParser(fetchScoreboard);
  const slateUtc = slateYmdToUtcDate(slateYmd);
  const etPrimary = formatYyyymmddInZone(slateUtc, ET);
  const etPrev = previousEtYyyymmdd(etPrimary);
  const etNext = formatYyyymmddInZone(new Date(slateUtc.getTime() + 86_400_000), ET);
  const merged: SlateGame[] = [];
  const seen = new Set<string>();
  for (const etYmd of [...new Set([etPrev, etPrimary, etNext])]) {
    try {
      const board = await fetchScoreboard(dateFromYyyymmddEt(etYmd));
      const parsed = await b2b.parseScoreboardForEtDay(etYmd, board);
      for (const g of parsed) {
        if (seen.has(g.id)) continue;
        seen.add(g.id);
        merged.push(g);
      }
    } catch {
      /* optional board day */
    }
  }
  return gamesOnSlateDate(merged, slateYmd);
}

export function buildHistoryOddsForRange(input: {
  dataRoot: string;
  from: string;
  to?: string;
  now?: Date;
  gamesByDate?: Record<string, SlateGame[]>;
  force?: boolean;
}): HistoryBuildReport {
  const range = resolveBackfillRange({ from: input.from, to: input.to, now: input.now });
  if ("error" in range) throw new Error(range.error);
  const days: HistoryBuildDayReport[] = [];
  for (const date of range.dates) {
    days.push(
      buildHistoryOddsForDate(input.dataRoot, date, {
        games: input.gamesByDate?.[date],
        force: input.force,
      })
    );
  }
  return { from: range.from, to: range.to, days };
}