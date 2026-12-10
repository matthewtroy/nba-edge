import type { GameLogCacheFile } from "./game-log-cache.js";
import type { HistoryLeg, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates, perMinuteRates, projectBaseline, projectedMinutes } from "./baseline.js";
import { computeCalibration } from "./grading.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import {
  effectiveNbDispersion,
  effectivePointsSd,
  observedCoefficientOfVariation,
  observedNbDispersion,
} from "./observed-dispersion.js";
import { winsorizedModelLogs } from "./rate-window.js";
import { REB_DISPERSION, AST_DISPERSION, THREES_DISPERSION } from "./distributions.js";

type StatMarket = "pts" | "reb" | "ast" | "3pm" | "q1";

function modelDispersion(market: string): number {
  if (market === "pts" || market === "q1pts") return 0.27;
  if (market === "reb" || market === "q1reb") return REB_DISPERSION;
  if (market === "ast" || market === "q1ast") return AST_DISPERSION;
  return THREES_DISPERSION;
}

function gameStat(g: PlayerGameLog, market: StatMarket): number {
  if (market === "3pm") return g.threes;
  if (market === "q1") return g.q1Pts ?? coalescePts(g.pts) * 0.26;
  if (market === "pts") return coalescePts(g.pts);
  return g[market];
}

export function spreadRatioTable(cache: GameLogCacheFile): Record<string, { model: number; observed: number; ratio: number; n: number }> {
  const markets: StatMarket[] = ["pts", "reb", "ast", "3pm", "q1"];
  const acc: Record<string, { model: number[]; observed: number[] }> = {};
  for (const m of markets) acc[m] = { model: [], observed: [] };

  for (const row of Object.values(cache)) {
    const logs = logsForModelRates(row.logs ?? []);
    if (logs.length < 8) continue;
    const rates = perMinuteRates(logs);
    if (!rates) continue;
    const mins = projectedMinutes(logs);
    const mean = projectBaseline(rates, mins);
    for (const market of markets) {
      const statMean =
        market === "3pm"
          ? mean.threes
          : market === "q1"
            ? mean.pts * 0.26
            : mean[market];
      const line = Math.max(1, Math.round(statMean * 0.85));
      const obsCv = observedCoefficientOfVariation(logs, market === "q1" ? "pts" : market === "3pm" ? "threes" : market);
      const obsDisp =
        market === "pts" || market === "q1"
          ? obsCv
          : observedNbDispersion(logs, market === "3pm" ? "threes" : market);
      if (obsDisp == null || !Number.isFinite(obsDisp)) continue;
      const prior = modelDispersion(market === "q1" ? "q1pts" : market === "3pm" ? "3pm" : market);
      const effective =
        market === "pts"
          ? effectivePointsSd(statMean, logs) / Math.max(statMean, 0.5)
          : market === "q1"
            ? effectiveNbDispersion("q1pts", logs)
            : effectiveNbDispersion(
                market === "3pm" ? "3pm" : (market as "reb"),
                logs
              );
      acc[market].model.push(prior);
      acc[market].observed.push(
        market === "pts" ? (obsCv ?? prior) : (obsDisp as number)
      );
      void line;
      void effective;
    }
  }
  const out: Record<string, { model: number; observed: number; ratio: number; n: number }> = {};
  for (const m of markets) {
    const n = acc[m].model.length;
    const model = n ? acc[m].model.reduce((s, v) => s + v, 0) / n : 0;
    const observed = n ? acc[m].observed.reduce((s, v) => s + v, 0) / n : 0;
    const baseline = modelDispersion(m === "q1" ? "q1pts" : m === "3pm" ? "3pm" : m);
    out[m] = { model: baseline, observed, ratio: observed / baseline, n };
  }
  return out;
}

export function meanMedianGrimes(
  cache: GameLogCacheFile,
  playerIdHint?: string
): {
  player: string;
  meanPts: number;
  medianPts: number;
  trimmedPts: number;
  deltaMeanMedian: number;
} | null {
  let target =
    playerIdHint != null ? cache[playerIdHint] : undefined;
  if (!target?.logs?.length) {
    target = Object.values(cache).find((r) =>
      r.logs?.some((g) => (g as { playerName?: string }).playerName?.toLowerCase().includes("grimes"))
    );
  }
  if (!target?.logs?.length) return null;
  const logs = logsForModelRates(target.logs);
  const pts = logs.map((g) => coalescePts(g.pts));
  const meanPts = pts.reduce((s, v) => s + v, 0) / pts.length;
  const sorted = [...pts].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianPts =
    sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
  const trimmedLogs = winsorizedModelLogs(target.logs);
  const trimRates = perMinuteRates(trimmedLogs);
  const trimmedPts = trimRates
    ? projectBaseline(trimRates, projectedMinutes(trimmedLogs)).pts
    : meanPts;
  return {
    player: "Quentin Grimes",
    meanPts,
    medianPts,
    trimmedPts,
    deltaMeanMedian: meanPts - medianPts,
  };
}

export function injuryBoostLines(picks: PickLeg[]): Array<{
  player: string;
  line: string;
  l5Without: string;
  boostInReason: boolean;
}> {
  const rows: Array<{ player: string; line: string; l5Without: string; boostInReason: boolean }> = [];
  for (const leg of picks) {
    const injuryTexts = (leg.reasons ?? [])
      .map((r) => (typeof r === "string" ? r : r.text))
      .filter((t) => isInjuryRedistributionReason(t));
    if (!injuryTexts.length) continue;
    rows.push({
      player: leg.playerName,
      line: `${leg.market} ${leg.line}+`,
      l5Without: (leg.recentVsLine ?? []).slice(0, 5).join("/"),
      boostInReason: injuryTexts.some((t) => /\+\d/.test(t)),
    });
  }
  return rows.slice(0, 40);
}

export function calibrationFromHistory(legs: HistoryLeg[]) {
  return computeCalibration(legs);
}

export function calibrationInjurySplit(legs: HistoryLeg[], injuryBoostedIds: Set<string>): {
  tagged: ReturnType<typeof computeCalibration>;
  other: ReturnType<typeof computeCalibration>;
} {
  const tagged = legs.filter((l) => injuryBoostedIds.has(l.id));
  const other = legs.filter((l) => !injuryBoostedIds.has(l.id));
  return {
    tagged: computeCalibration(tagged),
    other: computeCalibration(other),
  };
}