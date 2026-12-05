/** Shown price against model fair. Percent is the gap as a share of fair. */

export function priceVsFairTone(
  price: number,
  fair: number
): "over" | "under" | "even" {
  if (!(price > 1) || !(fair > 1)) return "even";
  if (price > fair + 0.004) return "over";
  if (price < fair - 0.004) return "under";
  return "even";
}

/** Edge badge for rows and cards: `+n% vs fair` (no fair dollar amounts). */
export function formatPriceVsFair(price: number, fair: number): string {
  if (!(price > 1) || !(fair > 1)) return "";
  const pct = Math.round(((price / fair - 1) * 100) * 10) / 10;
  if (Math.abs(pct) < 0.5) return "at fair";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct}% vs fair`;
}

/** Green when the bookie price is over fair, amber when it is under. */
export function priceVsFairClass(tone: "over" | "under" | "even"): string {
  if (tone === "over") return "text-price-green";
  if (tone === "under") return "text-amber-400";
  return "text-white/55";
}