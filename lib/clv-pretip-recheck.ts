import type { OfficialLegSnapshot } from "./official-card-time.js";
import type { MultiBet, PickLeg, SlateGame } from "./types.js";
import { pickLegHasPublishPrice, pricedLegsForGame } from "./clv-priced.js";
import { enrichClvRecordFromLeg } from "./clv-seed.js";
import { uniqueOddsApiMarketsForLegs, clvRecheckCreditsEstimate } from "./clv-markets.js";
import type { ClvLegRecord } from "./clv-store.js";
import { lookupLegPriceFromAllOdds } from "./clv-price.js";
import { appendOddsArchivePayload } from "./odds-archive.js";
import {
  gameClvAlreadyRechecked,
  markGameClvRechecked,
  type SweepStateFile,
} from "./sweep-state.js";

export const PRE_TIP_RECHECK_MIN_MS = 45 * 60 * 1000;
export const PRE_TIP_RECHECK_MAX_MS = 75 * 60 * 1000;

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
  oddsEventIdByGameId: Map<string, string>;
  fetchMarkets: OddsEventFetcher;
  extractAllOdds: (payload: unknown) => Map<string, Record<string, number>>;
  sweepState: SweepStateFile;
}

export function gamesInClvRecheckWindow(games: SlateGame[], now: Date): SlateGame[] {
  const t = now.getTime();
  return games.filter((g) => {
    const tip = Date.parse(g.startTime);
    if (!Number.isFinite(tip)) return false;
    const until = tip - t;
    return until >= PRE_TIP_RECHECK_MIN_MS && until <= PRE_TIP_RECHECK_MAX_MS;
  });
}

export function officialLegIdsFromMultis(multis: MultiBet[]): Set<string> {
  const ids = new Set<string>();
  for (const m of multis) {
    for (const id of m.legs) ids.add(id);
  }
  return ids;
}

/** All priced picks for a game (full slate, not card-only). */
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
  slateDate: string
): Promise<{ records: ClvLegRecord[]; creditsUsed: number } | null> {
  if (gameClvAlreadyRechecked(ctx.sweepState, game.id)) return null;
  const oddsEventId = ctx.oddsEventIdByGameId.get(game.id) ?? game.id;
  const legs = legsForClvRecheckGame(ctx.officialLegs, ctx.picksById, game.id);
  const officialIds = officialLegIdsFromMultis(ctx.multis);
  if (!legs.length) return null;
  const markets = uniqueOddsApiMarketsForLegs(legs);
  if (!markets.length) return null;

  const { data, remaining } = await ctx.fetchMarkets(ctx.apiKey, oddsEventId, markets);
  const creditsUsed = clvRecheckCreditsEstimate(markets.length);
  if (data) {
    appendOddsArchivePayload(ctx.dataRoot, oddsEventId, data, ctx.now);
  }
  if (!data) {
    markGameClvRechecked(ctx.sweepState, game.id, ctx.now, creditsUsed);
    return { records: [], creditsUsed };
  }

  const all = ctx.extractAllOdds(data);
  const records: ClvLegRecord[] = [];

  for (const leg of legs) {
    const snap = ctx.officialLegs[leg.id];
    const published = snap?.publishedPrice ?? leg.bestPrice;
    const bookie = snap?.publishedBookie ?? leg.bestBookie ?? "";
    if (published == null || published <= 1) continue;
    const sameBookie = lookupLegPriceFromAllOdds(all, leg, bookie);
    const bestQuote = lookupLegPriceFromAllOdds(all, leg);
    const base: ClvLegRecord = {
      legId: leg.id,
      gameId: game.id,
      slateDate,
      publishedPrice: published,
      publishedBookie: bookie,
      openPrice: snap?.publishedPrice != null ? published : leg.openPrice ?? published,
      closingPrice: sameBookie?.price,
      closingBestPrice: bestQuote?.price ?? undefined,
      closingBestBookie: bestQuote?.bookie,
      closingAt: ctx.now.toISOString(),
    };
    records.push(enrichClvRecordFromLeg(base, leg, officialIds.has(leg.id)));
  }

  markGameClvRechecked(ctx.sweepState, game.id, ctx.now, creditsUsed);
  if (remaining != null) {
    console.log(
      `clv pretip: ${game.awayTeam} @ ${game.homeTeam} · ${markets.length} markets · credits ~${creditsUsed} · remaining ${remaining}`
    );
  }
  return { records, creditsUsed };
}