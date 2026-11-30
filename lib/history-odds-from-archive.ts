import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { mergeRegionalHistoricalBundles } from "./history-odds-merge.js";
import { historyQuotePrice } from "./history-odds-quote.js";
import {
  listHistoricalArchiveEventIds,
  readHistoricalOddsArchivePayload,
} from "./odds-archive.js";

export function oddsPayloadFromArchive(raw: unknown): unknown | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { data?: unknown };
  if (row.data && typeof row.data === "object" && "data" in (row.data as object)) {
    return (row.data as { data?: unknown }).data ?? row.data;
  }
  if (row.data) return row.data;
  return raw;
}

/** Split backfill archive blob into regional Odds API payloads for extractOddsBundles. */
export function archiveToRegionalParts(raw: unknown): { region: string; payload: unknown }[] {
  if (!raw || typeof raw !== "object") return [];
  const row = raw as {
    regions?: Record<string, unknown>;
    data?: unknown;
  };
  if (row.regions && typeof row.regions === "object") {
    return Object.entries(row.regions).map(([region, payload]) => ({
      region,
      payload: oddsPayloadFromArchive(payload) ?? payload,
    }));
  }
  const legacy = oddsPayloadFromArchive(raw);
  if (legacy) return [{ region: "au", payload: legacy }];
  return [];
}

export function mergeRegionalOddsMaps(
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

export function gameIdsFromArchives(dataRoot: string, slateYmd: string): Set<string> {
  const ids = new Set<string>();
  for (const eventId of listHistoricalArchiveEventIds(dataRoot, slateYmd)) {
    const raw = readHistoricalOddsArchivePayload(dataRoot, slateYmd, eventId);
    if (raw && typeof raw === "object" && "gameId" in raw) {
      const gid = String((raw as { gameId?: string }).gameId ?? "");
      if (gid) ids.add(gid);
    }
  }
  return ids;
}

/** Merge all historical archive gzips for one slate day into one odds map (allOddsMap shape). */
export function buildOddsMapFromDateArchives(
  dataRoot: string,
  slateYmd: string
): Map<string, Record<string, HistoryOddsQuote>> {
  const maps: Map<string, Record<string, HistoryOddsQuote>>[] = [];
  for (const eventId of listHistoricalArchiveEventIds(dataRoot, slateYmd)) {
    const raw = readHistoricalOddsArchivePayload(dataRoot, slateYmd, eventId);
    const parts = archiveToRegionalParts(raw);
    if (parts.length) maps.push(mergeRegionalHistoricalBundles(parts));
  }
  return maps.length ? mergeRegionalOddsMaps(maps) : new Map();
}