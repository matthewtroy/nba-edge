import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { fairAndTakeFromProbability } from "./fair-price-sync.js";
import { isTrustedForMarket } from "./game-log-suspect.js";

export const MILESTONE_FAIR_PRICE_CAP = 100;
export const MILESTONE_MIN_LOG_GAMES = 8;

function doubleDoubleHit(log: PlayerGameLog): boolean {
  const pts = coalescePts(log.pts);
  if (pts == null) return false;
  return [pts >= 10, log.reb >= 10, log.ast >= 10].filter(Boolean).length >= 2;
}

function tripleDoubleHit(log: PlayerGameLog): boolean {
  const pts = coalescePts(log.pts);
  if (pts == null) return false;
  return pts >= 10 && log.reb >= 10 && log.ast >= 10;
}

export function empiricalMilestoneRate(
  logs: PlayerGameLog[],
  market: "dd" | "td"
): { rate: number; n: number } | null {
  const played = logs
    .filter((g) => g.minutes >= 1 && isTrustedForMarket(g, market))
    .slice(0, 30);
  if (played.length < 3) return null;
  const hits = played.filter((g) =>
    market === "dd" ? doubleDoubleHit(g) : tripleDoubleHit(g)
  ).length;
  return { rate: hits / played.length, n: played.length };
}

/** Blend model Monte Carlo p with the player's logged DD/TD rate. */
export function milestoneBlendedProbability(
  modelP: number,
  logs: PlayerGameLog[],
  market: "dd" | "td"
): { p: number; sufficient: boolean } {
  const emp = empiricalMilestoneRate(logs, market);
  if (!emp || emp.n < MILESTONE_MIN_LOG_GAMES) {
    return { p: modelP, sufficient: false };
  }
  const w = Math.min(0.55, emp.n / (emp.n + 12));
  const blended = w * emp.rate + (1 - w) * modelP;
  return { p: Math.min(0.95, Math.max(0.001, blended)), sufficient: true };
}

export function milestoneFairAndTake(
  p: number,
  sufficient: boolean,
  minEdge: number
): { fair: number; takeAt: number; fairUnavailable: boolean } {
  if (!sufficient || p < 0.008) {
    return { fair: 0, takeAt: 0, fairUnavailable: true };
  }
  const { fair, takeAt } = fairAndTakeFromProbability(p, minEdge);
  const cappedFair = Math.min(MILESTONE_FAIR_PRICE_CAP, fair);
  const cappedTake = Math.min(MILESTONE_FAIR_PRICE_CAP * 1.2, takeAt);
  return { fair: cappedFair, takeAt: cappedTake, fairUnavailable: false };
}