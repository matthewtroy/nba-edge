import type { Market } from "./types.js";
import {
  calibratedProbability,
  fitAllMarkets,
  fitPlattForMarket,
  type MarketPlattFit,
} from "./market-platt-calibration.js";
import { historyLegsFromData } from "./model-calibration-offline.js";
import { marketCalibrationTable, marketsOverCalibrated } from "./market-calibration-buckets.js";

let cachedFits: MarketPlattFit[] | null = null;
let cachedSince: string | null = null;

export function settledHistoryLegsSince(since = "2026-11-01") {
  return historyLegsFromData().filter((l) => l.date >= since);
}

export function marketPlattFitsForModel(since = "2026-11-01"): MarketPlattFit[] {
  if (cachedFits && cachedSince === since) return cachedFits;
  try {
    const legs = settledHistoryLegsSince(since);
    const over = marketsOverCalibrated(marketCalibrationTable(legs, { since }), 10, 10);
    const fits: MarketPlattFit[] = [];
    for (const market of ["pts", "reb", "ast", "3pm", "q1pts", "q1reb", "q1ast"] as const) {
      const f = fitPlattForMarket(legs, market);
      if (f) fits.push(f);
      else if (over.has(market)) {
        const fallback = fitPlattForMarket(legs, market, 4);
        if (fallback) fits.push(fallback);
      }
    }
    if (!fits.length) cachedFits = fitAllMarkets(legs);
    else cachedFits = fits;
    cachedSince = since;
  } catch {
    cachedFits = [];
    cachedSince = since;
  }
  return cachedFits!;
}

export function resetMarketPlattCache(): void {
  cachedFits = null;
  cachedSince = null;
}

function fitForMarket(market: string, fits: MarketPlattFit[]): MarketPlattFit | null {
  return fits.find((f) => f.market === market) ?? null;
}

export function applyMarketPlattCalibration(
  modelP: number,
  market: Market,
  fits?: MarketPlattFit[]
): number {
  const useFits = fits ?? marketPlattFitsForModel();
  const fit = fitForMarket(market, useFits);
  const out = calibratedProbability(fit, modelP);
  return Math.round(out * 1000) / 1000;
}