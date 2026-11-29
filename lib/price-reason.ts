import type { PickLeg } from "./types.js";
import type { LegReason } from "./leg-reason-types.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { canonBookiePrices, resolveCanonBookie } from "./bookie-totals.js";

export const PRICE_REASON_MIN_PCT = 15;

/** Second-best decimal at this leg's exact line (shown bookie excluded). */
export function nextBestBookiePrice(
  leg: PickLeg,
  shownBookie: string
): { price: number; count: number } | null {
  const raw = leg.bookiePrices;
  if (!raw || Object.keys(raw).length < 3) return null;
  const prices = canonBookiePrices(raw) as Record<string, number>;
  const keys = Object.keys(prices).filter((k) => prices[k]! > 1);
  if (keys.length < 3) return null;
  const shownKey = resolveCanonBookie(shownBookie) ?? shownBookie;
  const shown =
    legPriceAtBookie(leg, shownBookie) ?? prices[shownKey as keyof typeof prices];
  if (shown == null || shown <= 1) return null;
  const others = keys
    .filter((k) => (resolveCanonBookie(k) ?? k) !== shownKey)
    .map((k) => prices[k]!)
    .filter((p) => p > 1);
  if (others.length < 2) return null;
  const nextBest = Math.max(...others);
  return { price: nextBest, count: keys.length };
}

export function priceReasonBetterPct(shown: number, nextBest: number): number | null {
  if (nextBest <= 1 || shown <= nextBest + 1e-9) return null;
  const raw = (shown / nextBest - 1) * 100;
  const rounded = Math.round(raw / 5) * 5;
  if (rounded < PRICE_REASON_MIN_PCT) return null;
  return rounded;
}

/** User-visible copy; informational only — not supportive. */
export function priceReasonLine(leg: PickLeg, shownBookie: string): LegReason | null {
  const next = nextBestBookiePrice(leg, shownBookie);
  if (!next) return null;
  const shown =
    legPriceAtBookie(leg, shownBookie) ??
    (canonBookiePrices(leg.bookiePrices) as Record<string, number>)[
      resolveCanonBookie(shownBookie) ?? shownBookie
    ];
  if (shown == null || shown <= 1) return null;
  const pct = priceReasonBetterPct(shown, next.price);
  if (pct == null) return null;
  return {
    type: "price",
    text: `${pct}% better price than any other bookie`,
  };
}

export function attachPriceReasons(legs: PickLeg[], shownBookie: string): void {
  for (const leg of legs) {
    const line = priceReasonLine(leg, shownBookie);
    if (!line) continue;
    const prev = normalizeExisting(leg.reasons ?? []);
    const without = prev.filter((r) => r.type !== "price");
    leg.reasons = [...without, line];
  }
}

function normalizeExisting(input: PickLeg["reasons"]): LegReason[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((r) =>
      typeof r === "string"
        ? ({ type: "other" as const, text: r })
        : (r as LegReason)
    )
    .filter((r) => r.text?.trim());
}