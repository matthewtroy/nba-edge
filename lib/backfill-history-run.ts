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
  listHistoricalArchiveEventIds,
  readHistoricalOddsArchivePayload,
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
  previousEtYyyymmdd,
} from "../scripts/espn-parse.js";
import { sydneyTipDate } from "./slate-today.js";
import {
  historicalAccessDenied,
  snippetForLog,
} from "./historical-access-denied.js";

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
  requestAttempts: number;
  remaining?: number;
  stoppedLowCredits?: boolean;
};

export type BackfillReport = {
  from: string;
  to: string;
  days: BackfillDayReport[];
  totalCreditsUsed: number;
  totalRequestAttempts: number;
  deniedHistoricalAccess?: boolean;
};

function gamesOnSlateDate(games: SlateGame[], slateYmd: string): SlateGame[] {
  return games.filter((g) => sydneyTipDate(g.startTime) === slateYmd);
}

function snapshotIsoBeforeTip(tipIso: string, minutesBefore = 60): string {
  const ms = Date.parse(tipIso) - minutesBefore * 60_000;
  return new Date(ms).toISOString();
}

function creditDelta(
  res: { lastCost?: number; remaining?: number; attempted?: boolean },
  prevRemaining?: number
): { credits: number; attempt: boolean } {
  const attempt = res.attempted === true;
  if (res.lastCost != null && Number.isFinite(res.lastCost) && res.lastCost > 0) {
    return { credits: res.lastCost, attempt };
  }
  if (prevRemaining != null && res.remaining != null && prevRemaining > res.remaining) {
    return { credits: prevRemaining - res.remaining, attempt };
  }
  return { credits: 0, attempt };
}

function oddsPayloadFromArchive(raw: unknown): unknown | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { data?: unknown };
  if (row.data && typeof row.data === "object" && "data" in (row.data as object)) {
    return (row.data as { data?: unknown }).data ?? row.data;
  }
  if (row.data) return row.data;
  return raw;
}

async function loadGamesForSlateDate(
  slateYmd: string,
  fetchScoreboard: BackfillDeps["fetchScoreboard"],
  b2b: ReturnType<typeof createB2bScoreboardParser>
): Promise<SlateGame[]> {
  const slateUtc = slateYmdToUtcDate(slateYmd);
  const etPrimary = formatYyyymmddInZone(slateUtc, ET);
  const etPrev = previousEtYyyymmdd(etPrimary);
  const etNext = formatYyyymmddInZone(
    new Date(slateUtc.getTime() + 86_400_000),
    ET
  );
  const etDays = [...new Set([etPrev, etPrimary, etNext])];
  const merged: SlateGame[] = [];
  const seen = new Set<string>();
  for (const etYmd of etDays) {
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

function rebuildPayloadsFromArchives(dataRoot: string, slateYmd: string): unknown[] {
  const payloads: unknown[] = [];
  for (const eventId of listHistoricalArchiveEventIds(dataRoot, slateYmd)) {
    const raw = readHistoricalOddsArchivePayload(dataRoot, slateYmd, eventId);
    const inner = oddsPayloadFromArchive(raw);
    if (inner) payloads.push(inner);
  }
  return payloads;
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
  let totalAttempts = 0;
  let stopAll = false;
  let deniedHistoricalAccess = false;
  let remaining: number | undefined;

  for (const slateYmd of range.dates) {
    if (stopAll) break;
    const day: BackfillDayReport = {
      date: slateYmd,
      skipped: false,
      games: 0,
      creditsUsed: 0,
      requestAttempts: 0,
    };
    if (historyOddsExists(input.dataRoot, slateYmd)) {
      day.skipped = true;
      days.push(day);
      console.log(`backfill ${slateYmd}: skip (odds.json present)`);
      continue;
    }

    if (shouldStopOnLowCredits(remaining)) {
      day.stoppedLowCredits = true;
      stopAll = true;
      days.push(day);
      break;
    }

    const games = await loadGamesForSlateDate(slateYmd, input.deps.fetchScoreboard, b2b);
    day.games = games.length;
    const payloads: unknown[] = [];

    for (const game of games) {
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      const snapIso = snapshotIsoBeforeTip(game.startTime);
      const eventsRes = await input.deps.fetchJson(historicalEventsUrl(input.apiKey, snapIso));
      const beforeEvents = remaining;
      remaining = eventsRes.remaining ?? remaining;
      const evDelta = creditDelta(eventsRes, beforeEvents);
      day.creditsUsed += evDelta.credits;
      if (evDelta.attempt) day.requestAttempts += 1;
      if (historicalAccessDenied(eventsRes)) {
        deniedHistoricalAccess = true;
        const msg = snippetForLog(eventsRes.json);
        console.error(
          `HISTORICAL_ACCESS_DENIED: status=${eventsRes.status} body=${msg}`
        );
        stopAll = true;
        break;
      }
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      if (!eventsRes.ok) {
        console.warn(
          `backfill ${slateYmd} events: status=${eventsRes.status} body=${snippetForLog(eventsRes.json)}`
        );
        continue;
      }
      const body = eventsRes.json as {
        data?: { id: string; home_team: string; away_team: string; commence_time?: string }[];
      };
      const eventId = matchOddsEventIdForGame(game, body.data ?? []);
      if (!eventId) continue;

      if (historicalArchiveExists(input.dataRoot, slateYmd, eventId)) {
        const archived = oddsPayloadFromArchive(
          readHistoricalOddsArchivePayload(input.dataRoot, slateYmd, eventId)
        );
        if (archived) payloads.push(archived);
        continue;
      }

      const oddsRes = await input.deps.fetchJson(
        historicalEventOddsUrl(input.apiKey, eventId, snapIso)
      );
      const beforeOdds = remaining;
      remaining = oddsRes.remaining ?? remaining;
      const oddsDelta = creditDelta(oddsRes, beforeOdds);
      day.creditsUsed += oddsDelta.credits;
      if (oddsDelta.attempt) day.requestAttempts += 1;
      if (historicalAccessDenied(oddsRes)) {
        deniedHistoricalAccess = true;
        console.error(
          `HISTORICAL_ACCESS_DENIED: status=${oddsRes.status} body=${snippetForLog(oddsRes.json)}`
        );
        stopAll = true;
        break;
      }
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      if (!oddsRes.ok || !oddsRes.json) continue;
      const archivePayload = { pulledAt: snapIso, eventId, gameId: game.id, data: oddsRes.json };
      appendHistoricalOddsArchivePayload(input.dataRoot, slateYmd, eventId, archivePayload);
      const inner = oddsPayloadFromArchive(oddsRes.json) ?? oddsRes.json;
      payloads.push(inner);
    }

    const mergedPayloads =
      payloads.length > 0 ? payloads : rebuildPayloadsFromArchives(input.dataRoot, slateYmd);
    if (mergedPayloads.length) {
      const { all } = extractOddsBundles(mergedPayloads);
      writeHistoryOddsMap(input.dataRoot, slateYmd, all);
      console.log(
        `backfill ${slateYmd}: wrote odds.json · games=${games.length} · lines=${all.size} · credits≈${day.creditsUsed}` +
          (remaining != null ? ` · remaining=${remaining}` : "")
      );
    } else {
      console.log(`backfill ${slateYmd}: no odds payloads · games=${games.length}`);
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
    totalAttempts += day.requestAttempts;
    days.push(day);
  }

  return {
    from: range.from,
    to: range.to,
    days,
    totalCreditsUsed: totalCredits,
    totalRequestAttempts: totalAttempts,
    deniedHistoricalAccess: deniedHistoricalAccess || undefined,
  };
}

/** ESPN scoreboard helper: YYYY-MM-DD → UTC noon Date */
export function slateYmdToUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}
