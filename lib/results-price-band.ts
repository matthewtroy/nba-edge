/** Published-price bands for Results singles (same cut points as angle discovery). */
export function resultsPriceBandLabel(price: number): string {
  if (price < 2) return "$1.50–2";
  if (price < 3) return "$2–3";
  if (price < 5) return "$3–5";
  return "$5+";
}