import { bookieShortDisplayName } from "./bookie-display.js";

/** Header bookie line when some legs lack prices at the selected bookie (priced count, not missing). */
export function multiCardBookieHeaderLabel(input: {
  legBookie?: string;
  pricedCount: number;
  legCount: number;
  displayBook?: string;
  fallback?: string;
  showFairOnly?: boolean;
}): string | undefined {
  if (input.showFairOnly) return undefined;
  const { legBookie, pricedCount, legCount, displayBook, fallback } = input;
  const legLabel = legBookie ? bookieShortDisplayName(legBookie) : undefined;
  const displayLabel = displayBook ? bookieShortDisplayName(displayBook) : undefined;
  const fallbackLabel = fallback ? bookieShortDisplayName(fallback) : undefined;
  if (!legLabel) return displayLabel ?? fallbackLabel;
  if (pricedCount < legCount) {
    return `${legLabel} · ${pricedCount} of ${legCount}`;
  }
  return displayLabel ?? legLabel ?? fallbackLabel;
}