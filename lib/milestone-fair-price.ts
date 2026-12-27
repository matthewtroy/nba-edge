import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { fairAndTakeFromProbability } from "./fair-price-sync.js";
import { isTrustedForMarket } from "./game-log-suspect.js";

export const MILESTONE_MIN_LOG_GAMES = 8;
export const MILESTONE_MIN_BLEND_P = 0.01;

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

/** Player log rate blended with season projection (Monte Carlo on projected means). */
export function milestoneBlendedProbability(
  seasonProjectionP: number,
  logs: PlayerGameLog[],
  market: "dd" | "td"
): { p: number; sufficient: boolean } {
  const emp = empiricalMilestoneRate(logs, market);
  if (!emp || emp.n < MILESTONE_MIN_LOG_GAMES) {
    return { p: seasonProjectionP, sufficient: false };
  }
  const w = emp.n / (emp.n + 12);
  const blended = w * emp.rate + (1 - w) * seasonProjectionP;
  const p = Math.min(0.95, Math.max(MILESTONE_MIN_BLEND_P, blended));
  return { p, sufficient: true };
}

export type MilestoneLegPricing = {
  sufficient: boolean;
  probability: number;
  fair: number;
  takeAt: number;
  insufficientReason: string | null;
};

export function milestoneLegPricing(
  seasonProjectionP: number,
  logs: PlayerGameLog[],
  market: "dd" | "td",
  minEdge: number
): MilestoneLegPricing {
  const blended = milestoneBlendedProbability(seasonProjectionP, logs, market);
  if (!blended.sufficient || blended.p < MILESTONE_MIN_BLEND_P) {
    return {
      sufficient: false,
      probability: seasonProjectionP,
      fair: 0,
      takeAt: 0,
      insufficientReason: "Not enough data",
    };
  }
  const { fair, takeAt } = fairAndTakeFromProbability(blended.p, minEdge);
  return {
    sufficient: true,
    probability: blended.p,
    fair,
    takeAt,
    insufficientReason: null,
  };
}