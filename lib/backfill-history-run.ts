import type { SlateGame } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import {
  fetchHistoricalJson,
  historicalEventOddsUrl,
  historicalEventsUrl,
  historicalSlateEventsIso,
  parseBackfillRegions,
  shouldStopOnLowCredits,
} from "./historical-odds-request.js";
import { formatHistoricalOddsDateParam } from "./historical-date-iso.js";
import { logHistoricalNon2xx } from "./historical-fetch-log.js";
import { historicalHttpVerdict } from "./history-probe-verdict.js";
import {
  classifyHistoricalResponse,
  isHistoricalAccessDenied,
  parseHistoricalEventsList,
  regionHasHistoricalOdds,
} from "./historical-odds-access.js";
import { mergeRegionalHistoricalBundles } from "./history-odds-merge.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { historyQuotePrice, historyQuoteRegion } from "./history-odds-quote.js";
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
  stoppedEmptyMajority?: boolean;
  emptyEvents?: number;
  auPricedLegs?: number;
  usPricedLegs?: number;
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
  return formatHistoricalOddsDateParam(new Date(ms));
}

function backfillAccessDenied(res: {
  status: number;
  json: unknown;
  lastCost?: number;
}): boolean {
  const http = historicalHttpVerdict(res.status);
  if (http === "denied" || http === "invalid_request" || http === "rate_limited") return true;
  if (historicalAccessDenied(res)) return true;
  return isHistoricalAccessDenied(res.status, res.json, res.lastCost);
}

function applyCreditDelta(
  day: BackfillDayReport,
  res: { lastCost?: number; remaining?: number; attempted?: boolean },
  prevRemaining?: number
): void {
  const delta = creditDelta(res, prevRemaining);
  day.creditsUsed += delta.credits;
  if (delta.attempt) day.requestAttempts += 1;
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

function archiveToRegionalParts(raw: unknown): { region: string; payload: unknown }[] {
  if (!raw || typeof raw !== "object") return [];
  const row = raw as {
    regions?: Record<string, unknown>;
    data?: unknown;
  };
  if (row.regions && typeof row.regions === "object") {
    return Object.entries(row.regions).map(([region, payload]) => ({ region, payload }));
  }
  const legacy = oddsPayloadFromArchive(raw);
  if (legacy) return [{ region: "au", payload: legacy }];
  return [];
}

function mergeRegionalMaps(
  maps: Map<string, Record<string, HistoryOddsQuote>>[]
): Map<string, Record<string, HistoryOddsQuote>> {
  const out = new Map<string, Record<string, HistoryOddsQuote>>();
  for (const map of maps) {
    for (const [key, books] of map) {
      const row = out.get(key) ?? {};
      for (const [bookie, quote] of Object.entries(books)) {
        const prev = row[bookie];
        if (historyQuotePrice(quote) > historyQuotePrice(prev)) {
          row[bookie] = quote;
        }
      }
      out.set(key, row);
    }
  }
  return out;
}

function rebuildArchiveRegionalMaps(
  dataRoot: string,
  slateYmd: string
): Map<string, Record<string, HistoryOddsQuote>>[] {
  const maps: Map<string, Record<string, HistoryOddsQuote>>[] = [];
  for (const eventId of listHistoricalArchiveEventIds(dataRoot, slateYmd)) {
    const raw = readHistoricalOddsArchivePayload(dataRoot, slateYmd, eventId);
    const parts = archiveToRegionalParts(raw);
    if (parts.length) maps.push(mergeRegionalHistoricalBundles(parts));
  }
  return maps;
}

const BACKFILL_EMPTY_STOP_RATIO = 0.5;

export function shouldStopBackfillOnEmptyMajority(emptyEvents: number, gameCount: number): boolean {
  return gameCount > 0 && emptyEvents / gameCount > BACKFILL_EMPTY_STOP_RATIO;
}

export async function runHistoryBackfill(input: {
  dataRoot: string;
  apiKey: string;
  from: string;
  to?: string;
  deps: BackfillDeps;
  now?: Date;
  regions?: string[];
}): Promise<BackfillReport> {
  const regions = input.regions ?? parseBackfillRegions();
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
    const slateEventsIso = historicalSlateEventsIso(slateYmd);
    const eventsRes = await input.deps.fetchJson(historicalEventsUrl(input.apiKey, slateEventsIso));
    logHistoricalNon2xx(`backfill ${slateYmd} events`, eventsRes);
    const beforeEvents = remaining;
    remaining = eventsRes.remaining ?? remaining;
    applyCreditDelta(day, eventsRes, beforeEvents);
    if (backfillAccessDenied(eventsRes)) {
      deniedHistoricalAccess = true;
      console.error(
        `HISTORICAL_ACCESS_DENIED: status=${eventsRes.status} body=${snippetForLog(eventsRes.json)}`
      );
      stopAll = true;
      days.push(day);
      break;
    }
    const historicalEvents = parseHistoricalEventsList(eventsRes.json).events;
    const mergedMaps: Map<string, Record<string, HistoryOddsQuote>>[] = [];
    let emptyEvents = 0;

    for (const game of games) {
      if (shouldStopOnLowCredits(remaining)) {
        day.stoppedLowCredits = true;
        stopAll = true;
        break;
      }
      const eventId = matchOddsEventIdForGame(game, historicalEvents);
      if (!eventId) {
        console.warn(`backfill ${slateYmd}: no historical event for ${game.awayTeam}@${game.homeTeam}`);
        emptyEvents += 1;
        continue;
      }
      const histEvent = historicalEvents.find((e) => e.id === eventId);
      const snapIso = snapshotIsoBeforeTip(histEvent?.commence_time ?? game.startTime);

      if (historicalArchiveExists(input.dataRoot, slateYmd, eventId)) {
        const archived = readHistoricalOddsArchivePayload(input.dataRoot, slateYmd, eventId);
        const tagged = archiveToRegionalParts(archived);
        if (tagged.length) {
          mergedMaps.push(mergeRegionalHistoricalBundles(tagged));
          continue;
        }
      }

      const regionalParts: { region: string; payload: unknown }[] = [];
      let eventHasPrice = false;
      for (const region of regions) {
        const oddsRes = await input.deps.fetchJson(
          historicalEventOddsUrl(input.apiKey, eventId, snapIso, { region })
        );
        logHistoricalNon2xx(
          `backfill ${slateYmd} odds event=${eventId} region=${region}`,
          oddsRes
        );
        const beforeOdds = remaining;
        remaining = oddsRes.remaining ?? remaining;
        applyCreditDelta(day, oddsRes, beforeOdds);
        if (shouldStopOnLowCredits(remaining)) {
          day.stoppedLowCredits = true;
          stopAll = true;
          break;
        }
        if (backfillAccessDenied(oddsRes)) {
          deniedHistoricalAccess = true;
          console.error(
            `HISTORICAL_ACCESS_DENIED: event=${eventId} region=${region} status=${oddsRes.status} body=${snippetForLog(oddsRes.json)}`
          );
          stopAll = true;
          break;
        }
        const bucket = classifyHistoricalResponse(oddsRes.status, oddsRes.json, oddsRes.lastCost);
        if (regionHasHistoricalOdds(oddsRes.json)) {
          eventHasPrice = true;
          regionalParts.push({ region, payload: oddsRes.json });
        } else {
          console.log(
            `backfill ${slateYmd}: empty historical odds event=${eventId} region=${region} class=${bucket} status=${oddsRes.status}`
          );
        }
      }
      if (stopAll) break;
      if (!eventHasPrice) {
        emptyEvents += 1;
        continue;
      }
      const archivePayload = {
        pulledAt: snapIso,
        eventId,
        gameId: game.id,
        regions: Object.fromEntries(regionalParts.map((p) => [p.region, p.payload])),
      };
      appendHistoricalOddsArchivePayload(input.dataRoot, slateYmd, eventId, archivePayload);
      mergedMaps.push(mergeRegionalHistoricalBundles(regionalParts));
    }

    day.emptyEvents = emptyEvents;
    if (shouldStopBackfillOnEmptyMajority(emptyEvents, games.length)) {
      console.warn(
        `backfill ${slateYmd}: stop date — ${emptyEvents}/${games.length} events empty (>50%)`
      );
      day.stoppedEmptyMajority = true;
      stopAll = true;
    }

    const combined =
      mergedMaps.length > 0
        ? mergeRegionalMaps(mergedMaps)
        : mergeRegionalMaps(
            rebuildArchiveRegionalMaps(input.dataRoot, slateYmd).map((m) => m)
          );
    if (combined.size) {
      let auPriced = 0;
      let usPriced = 0;
      for (const books of combined.values()) {
        const hasAu = Object.values(books).some(
          (q) => historyQuoteRegion(q) === "au" && historyQuotePrice(q) > 1
        );
        const hasUs = Object.values(books).some(
          (q) => historyQuoteRegion(q) === "us" && historyQuotePrice(q) > 1
        );
        if (hasAu) auPriced += 1;
        else if (hasUs) usPriced += 1;
      }
      day.auPricedLegs = auPriced;
      day.usPricedLegs = usPriced;
      writeHistoryOddsMap(input.dataRoot, slateYmd, combined);
      console.log(
        `backfill ${slateYmd}: wrote odds.json · games=${games.length} · lines=${combined.size} · auKeys=${auPriced} usKeys=${usPriced} · credits≈${day.creditsUsed}` +
          (remaining != null ? ` · remaining=${remaining}` : "")
      );
    } else {
      console.log(`backfill ${slateYmd}: no odds payloads · games=${games.length} · emptyEvents=${emptyEvents}`);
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

/** Count games that would trigger historical odds pulls (skips days with odds.json). */
export async function countBackfillGamesToPull(input: {
  dataRoot: string;
  dates: string[];
  fetchScoreboard: BackfillDeps["fetchScoreboard"];
}): Promise<number> {
  const b2b = createB2bScoreboardParser(input.fetchScoreboard);
  let total = 0;
  for (const slateYmd of input.dates) {
    if (historyOddsExists(input.dataRoot, slateYmd)) continue;
    const games = await loadGamesForSlateDate(slateYmd, input.fetchScoreboard, b2b);
    total += games.length;
  }
  return total;
}

/** ESPN scoreboard helper: YYYY-MM-DD → UTC noon Date */
export function slateYmdToUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}
