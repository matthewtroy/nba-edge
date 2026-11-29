import type { HistoryLeg } from "./types.js";

export type MarketPlattFit = {
  market: string;
  /** Raw settled leg count in market. */
  n: number;
  /** Per-slate–capped effective sample size for shrink. */
  nEff: number;
  intercept: number;
  slope: number;
  /** Shrink weight toward identity: nEff / (nEff + 600). */
  shrink: number;
};

const SHRINK_DENOM = 600;
const PER_SLATE_CAP = 50;
const MIN_N = 8;
const SLOPE_MIN = 0.7;
const SLOPE_MAX = 1.3;
const INTERCEPT_MIN = -0.4;
const INTERCEPT_MAX = 0.4;
const GENTLE_P_LO = 0.3;
const GENTLE_P_HI = 0.8;
const GENTLE_MAX_DELTA = 0.08;

function logit(p: number): number {
  const clamped = Math.min(1 - 1e-6, Math.max(1e-6, p));
  return Math.log(clamped / (1 - clamped));
}

function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

/** Map HistoryLeg / results row outcomes to binary label; exclude void/pending/partial. */
export function historyLegHit(leg: HistoryLeg): 1 | 0 | null {
  const r = leg.result;
  if (!r || r === "void" || r === "partial" || r === "pending") return null;
  if (r === "hit" || r === "won") return 1;
  if (r === "miss" || r === "lost") return 0;
  return null;
}

export function effectivePlattSampleSize(legs: HistoryLeg[]): number {
  const byDate = new Map<string, number>();
  for (const l of legs) {
    const y = historyLegHit(l);
    if (y == null) continue;
    byDate.set(l.date, (byDate.get(l.date) ?? 0) + 1);
  }
  let nEff = 0;
  for (const c of byDate.values()) nEff += Math.min(c, PER_SLATE_CAP);
  return nEff;
}

function clampParams(slope: number, intercept: number): { slope: number; intercept: number } {
  return {
    slope: Math.min(SLOPE_MAX, Math.max(SLOPE_MIN, slope)),
    intercept: Math.min(INTERCEPT_MAX, Math.max(INTERCEPT_MIN, intercept)),
  };
}

/** MLE logistic: P(hit) = σ(intercept + slope × logit(p)). */
export function fitPlattLogisticMle(
  xs: number[],
  ys: number[],
  maxIter = 40
): { slope: number; intercept: number } | null {
  const n = xs.length;
  if (n < MIN_N) return null;
  let slope = 1;
  let intercept = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;
    for (let i = 0; i < n; i++) {
      const x = xs[i]!;
      const y = ys[i]!;
      const z = intercept + slope * x;
      const p = sigmoid(z);
      const w = p * (1 - p);
      if (w < 1e-12) continue;
      const diff = y - p;
      g0 += diff;
      g1 += diff * x;
      h00 += w;
      h01 += w * x;
      h11 += w * x * x;
    }
    const det = h00 * h11 - h01 * h01;
    if (Math.abs(det) < 1e-12) break;
    const d0 = (g0 * h11 - g1 * h01) / det;
    const d1 = (h00 * g1 - h01 * g0) / det;
    intercept += d0;
    slope += d1;
    if (Math.abs(d0) + Math.abs(d1) < 1e-7) break;
  }
  return clampParams(slope, intercept);
}

export function fitPlattForMarket(
  legs: HistoryLeg[],
  market: string,
  minN = MIN_N
): MarketPlattFit | null {
  const rows = legs.filter((l) => {
    if (l.market !== market) return false;
    const y = historyLegHit(l);
    return y != null && l.probability > 0 && l.probability < 1;
  });
  if (rows.length < minN) return null;
  const xs = rows.map((l) => logit(l.probability));
  const ys = rows.map((l) => historyLegHit(l)!);
  const mle = fitPlattLogisticMle(xs, ys);
  if (!mle) return null;
  const nEff = effectivePlattSampleSize(rows);
  const shrink = nEff / (nEff + SHRINK_DENOM);
  return {
    market,
    n: rows.length,
    nEff,
    intercept: mle.intercept,
    slope: mle.slope,
    shrink,
  };
}

function rawCalibratedLogit(fit: MarketPlattFit, p: number): number {
  const x = logit(p);
  const z = fit.shrink * (fit.intercept + fit.slope * x) + (1 - fit.shrink) * x;
  return z;
}

export function calibratedProbability(fit: MarketPlattFit | null, p: number): number {
  if (!fit || fit.n < MIN_N || fit.nEff < 1) return p;
  let out = sigmoid(rawCalibratedLogit(fit, p));
  if (p >= GENTLE_P_LO && p <= GENTLE_P_HI) {
    if (Math.abs(out - p) > GENTLE_MAX_DELTA + 1e-12) return p;
    out = p + Math.max(-GENTLE_MAX_DELTA, Math.min(GENTLE_MAX_DELTA, out - p));
  }
  return Math.min(1 - 1e-6, Math.max(1e-6, out));
}

export const PLATT_DEMO_P_GRID = [0.3, 0.5, 0.7, 0.85] as const;

export function plattDemoGrid(
  fits: MarketPlattFit[],
  pGrid = PLATT_DEMO_P_GRID
): { market: string; rows: { p: number; after: number }[] }[] {
  const out: { market: string; rows: { p: number; after: number }[] }[] = [];
  for (const fit of fits) {
    out.push({
      market: fit.market,
      rows: pGrid.map((p) => ({
        p,
        after: Math.round(calibratedProbability(fit, p) * 1000) / 1000,
      })),
    });
  }
  return out;
}

export function fitAllMarkets(
  legs: HistoryLeg[],
  markets = ["pts", "reb", "ast", "3pm", "q1pts", "q1reb", "q1ast"]
): MarketPlattFit[] {
  const out: MarketPlattFit[] = [];
  for (const market of markets) {
    const f = fitPlattForMarket(legs, market);
    if (f) out.push(f);
  }
  return out;
}