import { freezeLegTier } from "./leg-tier.js";
import type { ClvLegRecord, ClvStoreFile } from "./clv-store.js";
import type { MultiBet, PickLeg } from "./types.js";
import { officialLegIdSet, pickLegHasPublishPrice } from "./clv-priced.js";

export function stampPickOpenPrices(picks: PickLeg[]): boolean {
  let changed = false;
  for (const leg of picks) {
    if (!pickLegHasPublishPrice(leg)) continue;
    if (leg.openPrice != null && leg.openPrice > 1) continue;
    const p = leg.bestPrice;
    if (p == null || p <= 1) continue;
    leg.openPrice = p;
    changed = true;
  }
  return changed;
}

export function seedClvStoreFromPicks(
  store: ClvStoreFile,
  picks: PickLeg[],
  multis: MultiBet[],
  slateDate: string,
  now: Date
): number {
  const official = officialLegIdSet(multis);
  let count = 0;
  for (const leg of picks) {
    if (!pickLegHasPublishPrice(leg)) continue;
    const open = leg.openPrice ?? leg.bestPrice;
    if (open == null || open <= 1) continue;
    const bookie = leg.bestBookie ?? "";
    const prev = store.legs[leg.id];
    store.legs[leg.id] = {
      ...prev,
      legId: leg.id,
      gameId: leg.gameId,
      slateDate,
      publishedPrice: open,
      publishedBookie: bookie,
      openPrice: open,
      tags: leg.tags?.length ? [...leg.tags] : undefined,
      tier: leg.legTier ?? freezeLegTier(leg, bookie),
      market: leg.market,
      probability: leg.probability,
      officialBet: official.has(leg.id),
      ...(prev?.closingAt
        ? {
            closingPrice: prev.closingPrice,
            closingBestPrice: prev.closingBestPrice,
            closingBestBookie: prev.closingBestBookie,
            closingAt: prev.closingAt,
          }
        : {}),
    };
    count += 1;
  }
  store.updatedAt = now.toISOString();
  return count;
}

export function enrichClvRecordFromLeg(
  rec: ClvLegRecord,
  leg: PickLeg,
  official: boolean
): ClvLegRecord {
  return {
    ...rec,
    tags: leg.tags?.length ? [...leg.tags] : rec.tags,
    tier: rec.tier ?? leg.legTier ?? undefined,
    market: rec.market ?? leg.market,
    probability: rec.probability ?? leg.probability,
    officialBet: rec.officialBet ?? official,
  };
}