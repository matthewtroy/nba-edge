import { q1MultiBlendP } from "./q1-multi-probability.js";
import type { MultiBet, PickLeg, PlayerGameLog } from "./types.js";

function q1MultiScore(
  multi: MultiBet,
  picksById: Map<string, PickLeg>,
  logsByPlayer?: Map<string, PlayerGameLog[]>
): number {
  if (multi.legs.length < 3 || multi.legs.length > 6) return -Infinity;
  const games = new Set<string>();
  let score = 0;
  for (const id of multi.legs) {
    const leg = picksById.get(id);
    if (!leg || !leg.market.startsWith("q1")) return -Infinity;
    if (games.has(leg.gameId)) return -Infinity;
    games.add(leg.gameId);
    score += q1MultiBlendP(leg, logsByPlayer?.get(leg.playerId) ?? []);
  }
  return score;
}

function bestQ1Multi(
  candidates: MultiBet[],
  picksById: Map<string, PickLeg>,
  logsByPlayer?: Map<string, PlayerGameLog[]>
): MultiBet | null {
  let best: MultiBet | null = null;
  let bestScore = -Infinity;
  for (const m of candidates) {
    const score = q1MultiScore(m, picksById, logsByPlayer);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    } else if (score === bestScore && best && m.legs.length > best.legs.length) {
      best = m;
    }
  }
  return best;
}

/** At most one Q1 Multi per slate — keep highest blend-ranked 1-leg-per-game build. */
export function dedupeQ1Multis(
  bets: MultiBet[],
  picksById: Map<string, PickLeg>,
  logsByPlayer?: Map<string, PlayerGameLog[]>
): MultiBet[] {
  const q1s = bets.filter((b) => b.type === "q1Multi");
  if (q1s.length <= 1) return bets;
  const rest = bets.filter((b) => b.type !== "q1Multi");
  const picked = bestQ1Multi(q1s, picksById, logsByPlayer);
  return picked ? [...rest, picked] : rest;
}