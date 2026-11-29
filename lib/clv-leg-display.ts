import type { OfficialLegSnapshot } from "./official-card-time.js";
import type { ClvStoreFile } from "./clv-store.js";
import { lineMovementBadge, type LineMovementBadge } from "./line-movement.js";
import type { PickLeg } from "./types.js";

export function publishedPriceForLeg(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg
): number | null {
  const p = snap?.publishedPrice ?? leg.bestPrice;
  if (p == null || p <= 1) return null;
  return p;
}

export function laterPriceForLeg(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg,
  store: ClvStoreFile | null
): number | null {
  const fromStore = store?.legs[leg.id]?.laterPrice;
  if (fromStore != null && fromStore > 1) return fromStore;
  const close = store?.legs[leg.id]?.closingPrice ?? store?.legs[leg.id]?.closingBestPrice;
  if (close != null && close > 1) return close;
  if (snap?.laterPrice != null && snap.laterPrice > 1) return snap.laterPrice;
  if (snap?.closingPrice != null && snap.closingPrice > 1) return snap.closingPrice;
  return null;
}

export function legLineMovement(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg,
  store: ClvStoreFile | null
): LineMovementBadge | null {
  const pub = publishedPriceForLeg(snap, leg);
  const later = laterPriceForLeg(snap, leg, store);
  if (pub == null || later == null) return null;
  return lineMovementBadge(pub, later);
}