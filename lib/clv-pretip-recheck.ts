import fs from "fs";
import path from "path";
import type { OfficialLegSnapshot } from "./official-card-time.js";
import type { MultiBet, PickLeg, SlateGame } from "./types.js";
import { pickLegHasPublishPrice, pricedLegsForGame } from "./clv-priced.js";
import { enrichClvRecordFromLeg } from "./clv-seed.js";
import { uniqueOddsApiMarketsForLegs, clvRecheckCreditsEstimate } from "./clv-markets.js";
import type { ClvCloseSource, ClvLegRecord } from "./clv-store.js";
import { legLookupKeyForPick, lookupLegPriceFromAllOdds } from "./clv-price.js";
import { slateDataDir } from "./data-index.js";
import { myFeedBookies } from "./my-bookies.js";
import { legPriceAtBookie } from "./single-bookie.js";
import {
  emptyScoutPriceTrack,
  loadScoutPriceTrack,
  SCOUT_PRICE_TRACK_FILE,
  stampScoutLegClose,
} from "./scout-price-track.js";
import { appendOddsArchivePayload } from "./odds-archive.js";
import {
  gameClvPassDone,
  markGameClvRechecked,
  type ClvRecheckPass,
  type SweepStateFile,
} from "./sweep-state.js";

export const PRE_TIP_RECHECK_MIN_MS = 40 * 60 * 1000;
export const PRE_TIP_RECHECK_MAX_MS = 80 * 60 * 1000;
export const PRE_TIP_FINAL_MIN_MS = 0;
export const PRE_TIP_FINAL_MAX_MS = 25 * 60 * 1000;

export const CLV_PRETIP_EARLY_WINDOW_LABEL = "40–80m";
export const CLV_PRETIP_FINAL_WINDOW_LABEL = "0–25m";

/** Structured exit log for CI — always includes slate size and next tip. */
export function logClvPretipExit(
  reason: string,
  slate: SlateGame[],
  now: Date,
  counts?: { early: number; final: number }
): void {
  const early = counts?.early ?? gamesInClvRecheckWindow(slate, now).length;
  const final = counts?.final ?? gamesInClvFinalWindow(slate, now).length;
  const upcoming = slate
    .map((g) => ({ g, t: Date.parse(g.startTime) }))
    .filter((x) => Number.isFinite(x.t) && x.t > now.getTime())
    .sort((a, b) => a.t - b.t);
  const next = upcoming[0];
  const nextTip = next ? next.g.startTime : "none";
  const minutesUntil =
    next && Number.isFinite(next.t)
      ? String(Math.round((next.t - now.getTime()) / 60_000))
      : "?";
  console.log(
    `clv pretip: ${reason} · slate ${slate.length} games · early ${early} final ${final} · next tip ${nextTip} (${minutesUntil}m)`
  );
}

export interface OddsEventFetcher {
  (
    apiKey: string,
    eventId: string,
    markets: string[]
  ): Promise<{ data: unknown; remaining?: number }>;
}

export interface ClvRecheckContext {
  now: Date;
  dataRoot: string;
  apiKey: string;
  slate: SlateGame[];
  officialLegs: Record<string, OfficialLegSnapshot>;
  multis: MultiBet[];
  picksById: Map<string, PickLeg>;
  gamesSgmLegIds: Set<string>;
  oddsEventIdByGameId: Map<string, string>;
  fetchMarkets: OddsEventFetcher;
  extractAllOdds: (payload: unknown) => Map<string, Record<string, number>>;
  sweepState: SweepStateFile;
  /** When set, only legs already in clv-legs.json are re-priced. */
  trackedLegIds?: Set<string>;
}

function gamesInClvWindow(
  games: SlateGame[],
  now: Date,
  minMs: number,
  maxMs: number
): SlateGame[] {
  const t = now.getTime();
  return games.filter((g) => {
    const tip = Date.parse(g.startTime);
    if (!Number.isFinite(tip)) return false;
    const until = tip - t;
    return until >= minMs && until <= maxMs;
  });
}

export function gamesInClvRecheckWindow(games: SlateGame[], now: Date): SlateGame[] {
  return gamesInClvWindow(games, now, PRE_TIP_RECHECK_MIN_MS, PRE_TIP_RECHECK_MAX_MS);
}

export function gamesInClvFinalWindow(games: SlateGame[], now: Date): SlateGame[] {
  return gamesInClvWindow(games, now, PRE_TIP_FINAL_MIN_MS, PRE_TIP_FINAL_MAX_MS);
}

export function officialLegIdsFromMultis(multis: MultiBet[]): Set<string> {
  const ids = new Set<string>();
  for (const m of multis) {
    for (const id of m.legs) ids.add(id);
  }
  return ids;
}

/** All priced picks for a game (full slate, not card-only). */
export function trackedClvLegsForGame(legs: PickLeg[], trackedLegIds: Set<string>): PickLeg[] {
  if (!trackedLegIds.size) return legs;
  return legs.filter((l) => trackedLegIds.has(l.id));
}

export function legsForClvRecheckGame(
  officialLegs: Record<string, OfficialLegSnapshot>,
  picksById: Map<string, PickLeg>,
  gameId: string
): PickLeg[] {
  const priced = pricedLegsForGame(picksById.values(), gameId);
  if (priced.length) return priced;
  const out: PickLeg[] = [];
  for (const snap of Object.values(officialLegs)) {
    if (snap.gameId !== gameId) continue;
    const live = picksById.get(snap.id);
    if (live && pickLegHasPublishPrice(live)) {
      out.push(live);
      continue;
    }
    if (snap.publishedPrice == null || snap.publishedPrice <= 1) continue;
    out.push({
      id: snap.id,
      gameId: snap.gameId,
      team: snap.team,
      opponent: snap.opponent ?? "",
      playerId: snap.playerId,
      playerName: snap.playerName,
      headshotUrl: snap.headshotUrl ?? "",
      market: snap.market as PickLeg["market"],
      line: snap.line,
      probability: snap.probability,
      fairPrice: snap.fairPrice,
      takeAt: snap.takeAt,
      tags: snap.tags ?? [],
      reasons: snap.reasons,
      bookiePrices: snap.bookiePrices,
      bestBookie: snap.publishedBookie,
      bestPrice: snap.publishedPrice,
    });
  }
  return out;
}

export async function runClvPretipRecheckForGame(
  ctx: ClvRecheckContext,
  game: SlateGame,
  slateDate: string,
  pass: ClvRecheckPass
): Promise<{ records: ClvLegRecord[]; creditsUsed: number } | null> {
  if (gameClvPassDone(ctx.sweepState, game.id, pass)) return null;
  const oddsEventId = ctx.oddsEventIdByGameId.get(game.id) ?? game.id;
  const priced = legsForClvRecheckGame(ctx.officialLegs, ctx.picksById, game.id);
  const legs = ctx.trackedLegIds?.size
    ? trackedClvLegsForGame(priced, ctx.trackedLegIds)
    : priced;
  const officialIds = officialLegIdsFromMultis(ctx.multis);
  if (!legs.length) return null;
  const markets = uniqueOddsApiMarketsForLegs(legs);
  if (!markets.length) return null;

  const { data, remaining } = await ctx.fetchMarkets(ctx.apiKey, oddsEventId, markets);
  const creditsUsed = clvRecheckCreditsEstimate(markets.length);
  const passLabel = pass === "final" ? "final" : "early";
  if (!data) {
    console.log(
      `clv pretip ${passLabel}: ${game.awayTeam} @ ${game.homeTeam} · odds fetch empty — will retry`
    );
    return { records: [], creditsUsed };
  }
  appendOddsArchivePayload(ctx.dataRoot, oddsEventId, data, ctx.now);

  const closeSource: ClvCloseSource = pass === "final" ? "final" : "early";
  const records: ClvLegRecord[] = [];
  const all = ctx.extractAllOdds(data);

  {
    for (const leg of legs) {
      const snap = ctx.officialLegs[leg.id];
      const published = snap?.publishedPrice ?? leg.bestPrice;
      const bookie = snap?.publishedBookie ?? leg.bestBookie ?? "";
      if (published == null || published <= 1) continue;
      const sameBookie = bookie
        ? lookupLegPriceFromAllOdds(all, leg, bookie)
        : null;
      const bestQuote = lookupLegPriceFromAllOdds(all, leg);
      const missing = !sameBookie && !bestQuote;
      const base: ClvLegRecord = {
        legId: leg.id,
        gameId: game.id,
        slateDate,
        publishedPrice: published,
        publishedBookie: bookie,
        openPrice: snap?.publishedPrice != null ? published : leg.openPrice ?? published,
        ...(missing
          ? {
              closeMissing: true,
              closeMissingReason: "line_not_offered",
              closingPrice: undefined,
              closingBestPrice: undefined,
              closingBestBookie: undefined,
            }
          : {
              closingPrice: sameBookie?.price,
              closingBestPrice: bestQuote?.price ?? undefined,
              closingBestBookie: bestQuote?.bookie,
            }),
        closingAt: ctx.now.toISOString(),
        closeSource,
      };
      records.push(
        enrichClvRecordFromLeg(base, leg, officialIds.has(leg.id), ctx.gamesSgmLegIds)
      );
    }
  }

  try {
    const dir = slateDataDir(ctx.dataRoot, slateDate);
    fs.mkdirSync(dir, { recursive: true });
    let track = loadScoutPriceTrack(dir) ?? emptyScoutPriceTrack(slateDate, ctx.now);
    const at = ctx.now.toISOString();
    for (const rec of records) {
      if (rec.closingPrice == null || rec.closingPrice <= 1) continue;
      const leg = legs.find((l) => l.id === rec.legId);
      const books = leg ? all.get(legLookupKeyForPick(leg)) : undefined;
      const others: number[] = [];
      if (leg && books) {
        const priced = { ...leg, bookiePrices: books };
        for (const book of myFeedBookies()) {
          if (book === rec.publishedBookie) continue;
          const p = legPriceAtBookie(priced, book);
          if (p != null && p > 1) others.push(p);
        }
      }
      track = stampScoutLegClose(track, {
        legId: rec.legId,
        price: rec.closingPrice,
        at,
        kind: pass === "final" ? "final" : "early",
        ...(others.length ? { otherBookiePrices: others } : {}),
        ...(leg ? { closeLine: leg.line } : {}),
      });
    }
    fs.writeFileSync(path.join(dir, SCOUT_PRICE_TRACK_FILE), JSON.stringify(track, null, 2));
  } catch (err) {
    console.warn("clv pretip: scout price path not written", err);
  }

  markGameClvRechecked(ctx.sweepState, game.id, ctx.now, creditsUsed, pass);
  console.log(
    `clv pretip ${passLabel}: ${game.awayTeam} @ ${game.homeTeam} · ${markets.length} markets · credits ~${creditsUsed}${
      remaining != null ? ` · remaining ${remaining}` : ""
    } · ${records.length} legs`
  );
  return { records, creditsUsed };
}