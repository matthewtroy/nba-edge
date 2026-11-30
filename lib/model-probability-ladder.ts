import type { PickLeg } from "./types.js";

export type LadderViolation = {
  playerName: string;
  market: string;
  lowerLine: number;
  higherLine: number;
  lowerP: number;
  higherP: number;
};

/** Model probability should not fall as the line rises (same player + market). */
export function probabilityLadderViolations(picks: PickLeg[]): LadderViolation[] {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  const out: LadderViolation[] = [];
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1]!;
      const hi = sorted[i]!;
      if (hi.probability + 1e-6 < lo.probability) {
        out.push({
          playerName: hi.playerName,
          market: hi.market,
          lowerLine: lo.line,
          higherLine: hi.line,
          lowerP: lo.probability,
          higherP: hi.probability,
        });
        if (out.length >= 8) return out;
      }
    }
  }
  return out;
}