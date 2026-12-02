/** Chronological 2/3 discovery · 1/3 holdout (never tune on holdout). */
export function discoveryHoldoutSplit(sortedSlates: string[]): {
  discovery: string[];
  holdout: string[];
} {
  const slates = [...sortedSlates].sort();
  const n = slates.length;
  if (!n) return { discovery: [], holdout: [] };
  const cut = Math.max(1, Math.floor((2 * n) / 3));
  return { discovery: slates.slice(0, cut), holdout: slates.slice(cut) };
}