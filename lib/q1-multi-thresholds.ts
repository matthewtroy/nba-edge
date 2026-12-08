const Q1_DEFAULT_GAP_PP = 0.2;
const Q1_CORE_MIN_FAIR = 1.3;

export function q1MultiMinFair(slateSize: number): number {
  if (slateSize > 0 && slateSize <= 4) return 1.25;
  return Q1_CORE_MIN_FAIR;
}

export function q1MultiMinMinutes(slateSize: number): number {
  if (slateSize > 0 && slateSize <= 4) return 22;
  return 24;
}

export function q1MultiHitGapPp(slateSize: number): number {
  if (slateSize > 0 && slateSize <= 4) return 0.28;
  return Q1_DEFAULT_GAP_PP;
}

export function q1MultiMinGames(slateSize: number): number {
  if (slateSize > 0 && slateSize <= 4) return 2;
  return 3;
}

export function passesQ1MultiHitGapForSlate(
  leg: import("./types.js").PickLeg,
  slateSize: number
): boolean {
  const hr = leg.q1Last10HitRate;
  if (hr == null) return true;
  const model = leg.modelProbability ?? leg.probability;
  return model - hr <= q1MultiHitGapPp(slateSize) + 1e-9;
}

export function q1LegDropReason(
  leg: import("./types.js").PickLeg,
  slateSize: number
): string | null {
  if (!leg.market.startsWith("q1")) return "not Q1 market";
  if (!leg.starterEligible) return "not starter-eligible";
  const minMin = q1MultiMinMinutes(slateSize);
  if ((leg.projectedMinutes ?? 0) < minMin) {
    return `projected ${(leg.projectedMinutes ?? 0).toFixed(0)} min < ${minMin}`;
  }
  const minFair = q1MultiMinFair(slateSize);
  if (leg.fairPrice < minFair) {
    return `fair ${leg.fairPrice.toFixed(2)} < ${minFair.toFixed(2)}`;
  }
  const hr = leg.q1Last10HitRate;
  if (hr != null) {
    const model = leg.modelProbability ?? leg.probability;
    const gap = model - hr;
    const maxGap = q1MultiHitGapPp(slateSize);
    if (gap > maxGap + 1e-9) {
      return `L10 hit ${(hr * 100).toFixed(0)}% vs model ${(model * 100).toFixed(0)}% (−${(gap * 100).toFixed(0)}pp > ${(maxGap * 100).toFixed(0)}pp)`;
    }
  }
  return null;
}