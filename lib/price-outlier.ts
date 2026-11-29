import type { PickLeg } from "./types.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { canonBookiePrices, resolveCanonBookie } from "./bookie-totals.js";

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function formatAgeSydney(pulledAt: string | undefined): string {
  if (!pulledAt) return "";
  const pulled = Date.parse(pulledAt);
  if (Number.isNaN(pulled)) return "";
  const ageMin = Math.max(0, Math.round((Date.now() - pulled) / 60_000));
  return ageMin > 0 ? `${ageMin}m old` : "just pulled";
}

/**
 * Informational admin copy when shown bookie is ≥1.25× median of others (≥3 books).
 * Does not change probability, tier, or selection.
 */
export function priceOutlierAdminNote(leg: PickLeg, shownBookie: string): string | null {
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
  const med = median(others);
  if (shown < med * 1.25 - 1e-9) return null;
  const age = formatAgeSydney(leg.oddsPulledAt);
  const ageSuffix = age ? ` · ${age}` : "";
  return `Best price: ${shownBookie} $${shown.toFixed(2)} vs typical $${med.toFixed(2)}${ageSuffix}`;
}

export function attachPriceOutlierAdminNotes(
  legs: PickLeg[],
  shownBookie: string
): void {
  for (const leg of legs) {
    const note = priceOutlierAdminNote(leg, shownBookie);
    if (!note) continue;
    const prev = leg.adminNotes ?? [];
    if (!prev.includes(note)) leg.adminNotes = [...prev, note];
  }
}