/** Closing line value — published vs close (decimal odds). */

export function legClvRatio(publishedPrice: number, closingPrice: number): number | null {
  if (!Number.isFinite(publishedPrice) || !Number.isFinite(closingPrice)) return null;
  if (publishedPrice <= 1 || closingPrice <= 1) return null;
  return publishedPrice / closingPrice - 1;
}

/** Product of published/close ratios minus 1 (official multi). */
export function betClvFromLegRatios(publishedOverClose: number[]): number | null {
  if (!publishedOverClose.length) return null;
  let prod = 1;
  for (const r of publishedOverClose) {
    if (!Number.isFinite(r) || r <= 0) return null;
    prod *= r;
  }
  return prod - 1;
}

export function legBeatClose(publishedPrice: number, closingPrice: number): boolean | null {
  const clv = legClvRatio(publishedPrice, closingPrice);
  if (clv == null) return null;
  return clv > 1e-9;
}