import type { Market, PickLeg } from "./types.js";
import { hitRateAtLineLast10 } from "./leg-history.js";
import { MODEL_CAP_PULLBACK_PP } from "./probability-ceiling.js";
import { logsForModelRates } from "./baseline.js";
import type { PlayerGameLog } from "./types.js";
import {
  DEFAULT_MIN_EDGE_FAIR,
  syncLegFairTakeAt,
} from "./fair-price-sync.js";

export const MODEL_HIT_RATE_AUDIT_GAP_PP = 0.25;
export const MODEL_HIT_RATE_AUDIT_MIN_GAMES = 8;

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

export type FairLadderViolation = {
  playerName: string;
  market: string;
  lowerLine: number;
  higherLine: number;
  lowerFair: number;
  higherFair: number;
};

/** Over lines: fair (= 1/p) must not fall as the line rises. */
export function fairLadderViolations(picks: PickLeg[]): FairLadderViolation[] {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    if (p.market === "dd" || p.market === "td") continue;
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  const out: FairLadderViolation[] = [];
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1]!;
      const hi = sorted[i]!;
      if (hi.fairPrice + 1e-6 < lo.fairPrice) {
        out.push({
          playerName: hi.playerName,
          market: hi.market,
          lowerLine: lo.line,
          higherLine: hi.line,
          lowerFair: lo.fairPrice,
          higherFair: hi.fairPrice,
        });
        if (out.length >= 8) return out;
      }
    }
  }
  return out;
}

export type HitRateGapViolation = {
  playerName: string;
  market: string;
  line: number;
  probability: number;
  hitRateLast10: number;
  gapPp: number;
  sampleGames: number;
};

/** Model p more than 25pp above last-10 hit rate when n ≥ 8. */
/** Pull model p toward last-10 hit rate when sample n≥8 and gap exceeds audit threshold. */
export function capModelToLastTenHitRate(
  modelP: number,
  market: Market,
  line: number,
  logs: PlayerGameLog[]
): number {
  const modelLogs = logsForModelRates(logs);
  if (modelLogs.length < MODEL_HIT_RATE_AUDIT_MIN_GAMES) return modelP;
  const hr = hitRateAtLineLast10(modelLogs, market, line);
  if (hr == null) return modelP;
  if (modelP <= hr + MODEL_HIT_RATE_AUDIT_GAP_PP + 1e-9) return modelP;
  return Math.min(modelP, Math.min(0.95, hr + MODEL_CAP_PULLBACK_PP));
}

/** Pull reb model up when role shrink left it far below last-10 hit rate at the same line. */
export function floorRebModelToLastTenHitRate(
  modelP: number,
  market: Market,
  line: number,
  logs: PlayerGameLog[]
): number {
  if (market !== "reb") return modelP;
  const modelLogs = logsForModelRates(logs);
  if (modelLogs.length < MODEL_HIT_RATE_AUDIT_MIN_GAMES) return modelP;
  const hr = hitRateAtLineLast10(modelLogs, market, line);
  if (hr == null) return modelP;
  const gap = hr - modelP;
  if (gap <= 0.15 + 1e-9) return modelP;
  const floored = Math.max(modelP, Math.min(0.95, hr - 0.05));
  return Math.round(floored * 1000) / 1000;
}

export function modelHitRateGapViolations(
  picks: PickLeg[],
  logsByPlayer?: Map<string, PlayerGameLog[]>
): HitRateGapViolation[] {
  if (!logsByPlayer?.size) return [];
  const out: HitRateGapViolation[] = [];
  for (const leg of picks) {
    if (leg.market === "dd" || leg.market === "td") continue;
    const logs = logsForModelRates(logsByPlayer.get(leg.playerId) ?? []);
    const hr = hitRateAtLineLast10(logs, leg.market, leg.line);
    if (hr == null) continue;
    const sampleGames = Math.min(10, logs.length);
    if (sampleGames < MODEL_HIT_RATE_AUDIT_MIN_GAMES) continue;
    const gap = leg.probability - hr;
    if (gap > MODEL_HIT_RATE_AUDIT_GAP_PP + 1e-9) {
      out.push({
        playerName: leg.playerName,
        market: leg.market,
        line: leg.line,
        probability: leg.probability,
        hitRateLast10: hr,
        gapPp: Math.round(gap * 1000) / 10,
        sampleGames,
      });
      if (out.length >= 12) return out;
    }
  }
  return out;
}

/** Enforce non-increasing model P as lines rise (same player + market). */
export function enforceMonotonicModelProbabilities(
  picks: PickLeg[],
  opts?: { minEdge?: number; syncFair?: boolean }
): void {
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
      if (opts?.syncFair !== false) {
        syncLegFairTakeAt(leg, opts?.minEdge ?? DEFAULT_MIN_EDGE_FAIR);
      }
    }
  }
}