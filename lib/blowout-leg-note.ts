import { spreadBlowoutRisk } from "./game-lines-consensus.js";
import type { LegReason } from "./leg-reason-types.js";

/** Short leg copy when |spread| ≥ 9 (minutes risk), not only a badge flag. */
export function blowoutSpreadLegNote(spread: number | undefined): string | null {
  if (spread == null || !Number.isFinite(spread) || !spreadBlowoutRisk(spread)) {
    return null;
  }
  const abs = Math.round(Math.abs(spread) * 10) / 10;
  return `Blowout note: spread ${abs} — minutes may sit in a rout`;
}

export function blowoutLegReason(spread: number | undefined): LegReason | null {
  const text = blowoutSpreadLegNote(spread);
  if (!text) return null;
  return { type: "context", text };
}