import type { PickLeg } from "./types.js";

export type LadderViolation = {
  playerName: string;
  market: string;
  lowerLine: number;
  higherLine: number;
  lowerP: number;
  higherP: number;
};

/** Over lines: model P must not rise as the line rises (same player + market). */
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
      if (hi.probability > lo.probability + 1e-6) {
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

/** Enforce non-increasing model P as lines rise (same player + market). */
export function enforceMonotonicModelProbabilities(picks: PickLeg[]): void {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    let prevP = 1;
    for (const leg of sorted) {
      const raw = leg.modelProbability ?? leg.probability;
      const fixedMp = Math.min(raw, prevP);
      leg.modelProbability = Math.round(fixedMp * 1000) / 1000;
      if (leg.preBlendModelProbability != null) {
        leg.preBlendModelProbability = Math.round(Math.min(leg.preBlendModelProbability, prevP) * 1000) / 1000;
      }
      const fixedP = Math.min(leg.probability, fixedMp, prevP);
      leg.probability = Math.round(fixedP * 1000) / 1000;
      prevP = leg.probability;
    }
  }
}