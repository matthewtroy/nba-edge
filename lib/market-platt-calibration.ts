import type { HistoryLeg } from "./types.js";

export type MarketPlattFit = {
  market: string;
  n: number;
  intercept: number;
  slope: number;
  /** Shrink weight toward identity when n is small (0–1). */
  shrink: number;
};

function logit(p: number): number {
  const clamped = Math.min(1 - 1e-6, Math.max(1e-6, p));
  return Math.log(clamped / (1 - clamped));
}

/** Simple Platt scaling on logit(model p) → logit(outcome). */
export function fitPlattForMarket(
  legs: HistoryLeg[],
  market: string,
  minN = 8
): MarketPlattFit | null {
  const rows = legs.filter(
    (l) =>
      l.market === market &&
      l.result &&
      l.result !== "void" &&
      l.probability > 0 &&
      l.probability < 1
  );
  if (rows.length < minN) return null;
  const xs = rows.map((l) => logit(l.probability));
  const ys = rows.map((l) => (l.result === "hit" ? 1 : 0));
  const n = xs.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]!;
    sy += ys[i]!;
    sxx += xs[i]! * xs[i]!;
    sxy += xs[i]! * ys[i]!;
  }
  const denom = n * sxx - sx * sx;
  const slope = Math.abs(denom) < 1e-9 ? 1 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const shrink = Math.min(1, n / 40);
  return { market, n, intercept, slope, shrink };
}

export function calibratedProbability(
  fit: MarketPlattFit,
  p: number
): number {
  const z = fit.shrink * (fit.intercept + fit.slope * logit(p)) + (1 - fit.shrink) * logit(p);
  return 1 / (1 + Math.exp(-z));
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