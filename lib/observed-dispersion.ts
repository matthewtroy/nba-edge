import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import {
  AST_DISPERSION,
  Q1_PTS_DISPERSION,
  Q1_REB_AST_DISPERSION,
  REB_DISPERSION,
  THREES_DISPERSION,
} from "./distributions.js";

type RateStat = "pts" | "reb" | "ast" | "threes";

const MARKET_CV_PTS = 0.27;
const SHRINK_K = 8;

const DEFAULT_NB: Record<Exclude<RateStat, "pts">, number> = {
  reb: REB_DISPERSION,
  ast: AST_DISPERSION,
  threes: THREES_DISPERSION,
};

function playedLogs(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logsForModelRates(logs).filter((g) => g.minutes >= 8);
}

function statValues(logs: PlayerGameLog[], stat: RateStat): number[] {
  return logs.map((g) =>
    stat === "threes" ? g.threes : stat === "pts" ? coalescePts(g.pts) : g[stat]
  );
}

export function observedCoefficientOfVariation(
  logs: PlayerGameLog[],
  stat: RateStat
): number | null {
  const played = playedLogs(logs);
  if (played.length < 5) return null;
  const vals = statValues(played, stat);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  if (mean < 0.35) return null;
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  return Math.sqrt(variance) / mean;
}

export function observedNbDispersion(logs: PlayerGameLog[], stat: Exclude<RateStat, "pts">): number | null {
  const played = playedLogs(logs);
  if (played.length < 5) return null;
  const vals = statValues(played, stat);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  if (mean < 0.2) return null;
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  return 1 + variance / Math.max(mean, 0.05);
}

function shrinkTowardMarket(
  player: number,
  market: number,
  n: number
): number {
  const shrunk = (n * player + SHRINK_K * market) / (n + SHRINK_K);
  return Math.max(shrunk, player, market);
}

/** Model sd for points — never below shrunk observed game-to-game width. */
export function effectivePointsSd(mean: number, logs: PlayerGameLog[]): number {
  const modelSd = MARKET_CV_PTS * mean;
  const cv = observedCoefficientOfVariation(logs, "pts");
  const played = playedLogs(logs);
  if (cv == null || played.length < 5) return modelSd;
  const effCv = shrinkTowardMarket(cv, MARKET_CV_PTS, played.length);
  return Math.max(modelSd, effCv * mean);
}

export function effectiveNbDispersion(
  market: "reb" | "ast" | "3pm" | "q1pts" | "q1reb" | "q1ast",
  logs: PlayerGameLog[]
): number {
  const defaults: Record<string, number> = {
    reb: REB_DISPERSION,
    ast: AST_DISPERSION,
    "3pm": THREES_DISPERSION,
    q1pts: Q1_PTS_DISPERSION,
    q1reb: Q1_REB_AST_DISPERSION,
    q1ast: Q1_REB_AST_DISPERSION,
  };
  const prior = defaults[market] ?? REB_DISPERSION;
  const played = playedLogs(logs);
  if (market === "q1pts") {
    const cv = observedCoefficientOfVariation(logs, "pts");
    if (cv == null) return prior;
    const scaled = 1 + cv * cv * 2;
    return shrinkTowardMarket(scaled, prior, played.length);
  }
  const stat: Exclude<RateStat, "pts"> =
    market === "3pm" ? "threes" : market === "q1reb" ? "reb" : "ast";
  const obs = observedNbDispersion(logs, stat);
  if (obs == null) return prior;
  return shrinkTowardMarket(obs, prior, played.length);
}

export const MARKET_DISPERSION_PRIORS = {
  ptsCv: MARKET_CV_PTS,
  ...DEFAULT_NB,
  q1pts: Q1_PTS_DISPERSION,
  q1reb: Q1_REB_AST_DISPERSION,
  q1ast: Q1_REB_AST_DISPERSION,
};