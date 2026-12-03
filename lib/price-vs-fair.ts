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

export function formatPriceVsFair(price: number, fair: number): string {
  const shown = `$${price.toFixed(2)} · fair $${fair.toFixed(2)}`;
  const tone = priceVsFairTone(price, fair);
  if (tone === "even") return `${shown} · at fair`;
  const pct = Math.round(Math.abs(price / fair - 1) * 100);
  const side = tone === "over" ? "over fair" : "under fair";
  return `${shown} · ${pct}% ${side}`;
}

/** Green when the bookie price is over fair, amber when it is under. */
export function priceVsFairClass(tone: "over" | "under" | "even"): string {
  if (tone === "over") return "text-price-green";
  if (tone === "under") return "text-amber-400";
  return "text-white/55";
}
