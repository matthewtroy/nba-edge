/** Minimum bookie decimal vs model fair for any published card leg. */
export const CARD_PUBLISHED_MIN_FAIR_MULTIPLIER = 0.9;

export function publishedLegMeetsMinFair(
  price: number | null | undefined,
  fair: number
): boolean {
  if (price == null || price <= 1 || fair <= 1) return false;
  return price + 1e-9 >= fair * CARD_PUBLISHED_MIN_FAIR_MULTIPLIER;
}