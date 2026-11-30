import path from "path";
import type { SlateGame } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import {
  fetchHistoricalJson,
  historicalEventOddsUrl,
  historicalEventsUrl,
  shouldStopOnLowCredits,
} from "./historical-odds-request.js";
import {
  appendHistoricalOddsArchivePayload,
  historicalArchiveExists,
} from "./odds-archive.js";
import {
  historyOddsExists,
  writeHistoryOddsMap,
  writeHistoryInjuries,
} from "./history-odds-map.js";
import { injuriesAtPublishCutoff } from "./historical-injury-backfill.js";
import { extractOddsBundles } from "../scripts/fetch/odds-events.js";
import { matchOddsEventIdForGame } from "./odds-team-match.js";
import {
  createB2bScoreboardParser,
  dateFromYyyymmddEt,
  formatYyyymmddInZone,
} from "../scripts/espn-parse.js";

const ET = "America/New_York";

export type BackfillDeps = {
  fetchScoreboard: (d: Date) => Promise<unknown>;
  fetchJson: typeof fetchHistoricalJson;
  fetchInjuryPdf?: typeof injuriesAtPublishCutoff;
};

export type BackfillDayReport = {
  date: string;
  skipped: boolean;
  games: number;
  creditsUsed: number;
  remaining?: number;
  stoppedLowCredits?: boolean;
};

export type BackfillReport = {
  from: string;
  to: string;
  days: BackfillDayReport[];
  totalCreditsUsed: number;
};

function gamesOnSlateDate(games: SlateGame[], slateYmd: string): SlateGame[] {
  return games.filter((g) => g.startTime.slice(0, 10) === slateYmd);
}

function snapshotIsoBeforeTip(tipIso: string, minutesBefore = 60): string {
  const ms = Date.parse(tipIso) - minutesBefore * 60_000;
  return new Date(ms).toISOString();
}

export async function runHistoryBackfill(input: {
  dataRoot: string;
  apiKey: string;
  from: string;
  to?: string;
  deps: BackfillDeps;
  now?: Date;
}): Promise<BackfillReport> {
  const range = resolveBackfillRange({ from: input.from, to: input.to, now: input.now });
  if ("error" in range) throw new Error(range.error);

  const b2b = createB2bScoreboardParser(input.deps.fetchScoreboard);
  const days: BackfillDayReport[] = [];
  let totalCredits = 0;
  let stopAll = false;

  for (const slateYmd of range.dates) {
    if (stopAll) break;
    const day: BackfillDayReport = {
      date: slateYmd,
      skipped: false,
      games: 0,
      creditsUsed: 0,
    };
    if (historyOddsExists(input.dataRoot, slateYmd)) {
      day.skipped = true;
      days.push(day);
      continue;
    }

    const slateUtc = slateYmdToUtcDate(slateYmd);
    const etYmd = formatYyyymmddInZone(slateUtc, ET);
    let board: unknown;
    try {
      board = await input.deps.fetchScoreboard(dateFromYyyymmddEt(etYmd));
    } catch {
      days.push(day);
      continue;
    }
    const parsed = await b2b.parseScoreboardForEtDay(etYmd, board);
    const games = gamesOnSlateDate(parsed, slateYmd);
    day.games = games.length;

    const payloads: unknown[] = [];
    let remaining: number | undefined;

    for (const game of games) {
      const snapIso = snapshotIsoBeforeTip(game.startTime);
      const eventsRes = await input.deps.fetchJson(historicalEventsUrl(input.apiKey, snapIso));
      day.creditsUsed += 1;
      remaining = eventsRes.remaining ?? remaining;
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      if (!eventsRes.ok) continue;
      const body = eventsRes.json as {
        data?: { id: string; home_team: string; away_team: string; commence_time?: string }[];
      };
      const eventId = matchOddsEventIdForGame(game, body.data ?? []);
      if (!eventId) continue;
      if (historicalArchiveExists(input.dataRoot, slateYmd, eventId)) continue;

      const oddsRes = await input.deps.fetchJson(
        historicalEventOddsUrl(input.apiKey, eventId, snapIso)
      );
      day.creditsUsed += 1;
      remaining = oddsRes.remaining ?? remaining;
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      if (!oddsRes.ok || !oddsRes.json) continue;
      const archivePayload = { pulledAt: snapIso, eventId, gameId: game.id, data: oddsRes.json };
      appendHistoricalOddsArchivePayload(input.dataRoot, slateYmd, eventId, archivePayload);
      const inner = (oddsRes.json as { data?: unknown }).data ?? oddsRes.json;
      payloads.push(inner);
    }

    if (payloads.length) {
      const { all } = extractOddsBundles(payloads);
      writeHistoryOddsMap(input.dataRoot, slateYmd, all);
    }

    try {
      const injFetcher = input.deps.fetchInjuryPdf ?? injuriesAtPublishCutoff;
      const injuries = await injFetcher(slateYmd, games);
      if (injuries.length) writeHistoryInjuries(input.dataRoot, slateYmd, injuries);
    } catch (e) {
      console.warn(`backfill injuries ${slateYmd}:`, e instanceof Error ? e.message : e);
    }

    day.remaining = remaining;
    totalCredits += day.creditsUsed;
    days.push(day);
  }

  return { from: range.from, to: range.to, days, totalCreditsUsed: totalCredits };
}

/** ESPN scoreboard helper: YYYY-MM-DD → UTC noon Date */
export function slateYmdToUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}