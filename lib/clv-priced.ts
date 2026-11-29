import type { MultiBet, PickLeg } from "./types.js";

export function pickLegHasPublishPrice(leg: PickLeg): boolean {
  return (
    (leg.bestPrice != null && leg.bestPrice > 1) ||
    (leg.bookiePrices != null &&
      Object.values(leg.bookiePrices).some((v) => v != null && v > 1))
  );
}

export function pricedLegsForGame(picks: Iterable<PickLeg>, gameId: string): PickLeg[] {
  return [...picks].filter((p) => p.gameId === gameId && pickLegHasPublishPrice(p));
}

export function officialLegIdSet(multis: MultiBet[]): Set<string> {
  const ids = new Set<string>();
  for (const m of multis) {
    for (const id of m.legs) ids.add(id);
  }
  return ids;
}