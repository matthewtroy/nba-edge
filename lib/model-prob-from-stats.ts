import type { PlayerGameLog } from "./types.js";
import type { Market } from "./types.js";
import type { ProjectedStats } from "./baseline.js";
import { logsForModelRates, q1Share } from "./baseline.js";
import {
  probDoubleDouble,
  probMarketOver,
  probTripleDouble,
} from "./distributions.js";
import { effectiveNbDispersion, effectivePointsSd } from "./observed-dispersion.js";

export function rawModelProbability(
  market: Market,
  line: number,
  means: ProjectedStats,
  logs: PlayerGameLog[]
): number | null {
  const modelLogs = logsForModelRates(logs);
  if (market === "dd") return probDoubleDouble(means) >= 0.03 ? probDoubleDouble(means) : null;
  if (market === "td") return probTripleDouble(means) >= 0.03 ? probTripleDouble(means) : null;

  if (market === "q1pts" || market === "q1reb" || market === "q1ast") {
    const stat = market === "q1pts" ? "pts" : market === "q1reb" ? "reb" : "ast";
    const q1Mean = means[stat] * q1Share(logs, stat);
    const dispersion = effectiveNbDispersion(market, modelLogs);
    return probMarketOver(market, q1Mean, line, { dispersion });
  }

  const statKey =
    market === "3pm" ? "threes" : market === "pts" || market === "reb" || market === "ast" ? market : null;
  if (!statKey) return null;
  const mean = statKey === "threes" ? means.threes : means[statKey];
  const ptsSd =
    market === "pts" ? effectivePointsSd(means.pts, modelLogs) : undefined;
  if (market === "pts") {
    return probMarketOver("pts", mean, line, { pointsSd: ptsSd });
  }
  const dispersion = effectiveNbDispersion(market === "3pm" ? "3pm" : market, modelLogs);
  return probMarketOver(market, mean, line, { dispersion });
}