import type { OfficialLegSnapshot } from "./official-card-time.js";
import type { ClvStoreFile } from "./clv-store.js";
import { lineMovementBadge, type LineMovementBadge } from "./line-movement.js";
import { legPriceAtBookie } from "./single-bookie.js";
import type { PickLeg } from "./types.js";

export function publishedPriceForLeg(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg,
  shownBookie?: string
): number | null {
  const bookie = shownBookie ?? snap?.publishedBookie ?? leg.bestBookie ?? "";
  if (snap?.publishedBookie === bookie && snap.publishedPrice != null && snap.publishedPrice > 1) {
    return snap.publishedPrice;
  }
  if (bookie) {
    const atBookie = legPriceAtBookie(leg, bookie);
    if (atBookie != null && atBookie > 1) return atBookie;
  }
  const p = snap?.publishedPrice ?? leg.openPrice ?? leg.bestPrice;
  if (p == null || p <= 1) return null;
  return p;
}

export function laterPriceForLeg(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg,
  store: ClvStoreFile | null,
  shownBookie?: string
): number | null {
  const fromStore = store?.legs[leg.id]?.laterPrice;
  if (fromStore != null && fromStore > 1) return fromStore;
  const bookie = shownBookie ?? snap?.publishedBookie ?? leg.bestBookie ?? "";
  if (bookie) {
    const publishedBookie =
      snap?.publishedBookie ?? store?.legs[leg.id]?.publishedBookie ?? leg.bestBookie ?? "";
    if (publishedBookie === bookie) {
      const sameBookieClose =
        store?.legs[leg.id]?.closingPrice ?? leg.closingPrice ?? snap?.closingPrice;
      if (sameBookieClose != null && sameBookieClose > 1) return sameBookieClose;
    }
    return snap?.laterPrice != null && snap.laterPrice > 1 ? snap.laterPrice : null;
  }
  const close =
    store?.legs[leg.id]?.closingPrice ??
    leg.closingPrice ??
    snap?.closingPrice ??
    store?.legs[leg.id]?.closingBestPrice ??
    leg.closingBestPrice ??
    snap?.closingBestPrice;
  if (close != null && close > 1) return close;
  if (snap?.laterPrice != null && snap.laterPrice > 1) return snap.laterPrice;
  return null;
}

export function legLineMovement(
  snap: OfficialLegSnapshot | undefined,
  leg: PickLeg,
  store: ClvStoreFile | null,
  opts?: { shownBookie?: string }
): LineMovementBadge | null {
  const shownBookie = opts?.shownBookie;
  const pub = publishedPriceForLeg(snap, leg, shownBookie);
  const later = laterPriceForLeg(snap, leg, store, shownBookie);
  if (pub == null || later == null) return null;
  return lineMovementBadge(pub, later);
}