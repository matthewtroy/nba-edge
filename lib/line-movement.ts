/** Tracking badge when a later price exists for a published leg. */

export type LineMovementTone = "shortened" | "drifted";

export interface LineMovementBadge {
  from: number;
  to: number;
  label: string;
  tone: LineMovementTone;
}

export function lineMovementBadge(
  publishedPrice: number,
  laterPrice: number
): LineMovementBadge | null {
  if (!Number.isFinite(publishedPrice) || !Number.isFinite(laterPrice)) return null;
  if (publishedPrice <= 1 || laterPrice <= 1) return null;
  if (Math.abs(publishedPrice - laterPrice) < 0.005) return null;
  const shortened = laterPrice < publishedPrice;
  return {
    from: publishedPrice,
    to: laterPrice,
    label: `$${publishedPrice.toFixed(2)} → $${laterPrice.toFixed(2)}`,
    tone: shortened ? "shortened" : "drifted",
  };
}

export function lineMovementToneClass(tone: LineMovementTone): string {
  return tone === "shortened" ? "text-price-green" : "text-red-400/80";
}