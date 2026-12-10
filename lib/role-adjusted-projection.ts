import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import type { ProjectedStats } from "./baseline.js";
import type { PerMinuteRates } from "./baseline.js";
import type { PlayerMinutesForecast } from "./minutes-forecast.js";
import { logsForModelRates, projectBaseline } from "./baseline.js";
import { playerLastName } from "./player-last-name.js";

export const HUB_PASSER_AST_PM = 0.11;
export const HUB_PASSER_SEASON_AST = 4;

/** High-assist big / facilitator from current + prior-season logs. */
export function isHubPasser(logs: PlayerGameLog[], position: string): boolean {
  const pos = (position ?? "").toUpperCase();
  const big = pos.includes("C") || pos === "PF";
  let played = logsForModelRates(logs);
  // Return sample may be thin — fall back to any ≥1 min logs with stats.
  if (played.length < 2) {
    played = logs.filter((g) => g.minutes >= 1 && coalescePts(g.pts) + g.reb + g.ast > 0);
  }
  if (played.length < 1) return false;
  const astPm =
    played.reduce((s, g) => s + g.ast, 0) /
    Math.max(1, played.reduce((s, g) => s + g.minutes, 0));
  const seasonAst =
    played.reduce((s, g) => s + g.ast, 0) / Math.max(1, played.length);
  // Thin return sample: one strong assist game still counts as hub-passer.
  if (big && astPm >= HUB_PASSER_AST_PM && seasonAst >= HUB_PASSER_SEASON_AST) {
    return true;
  }
  if (played.length < 5) return false;
  return astPm >= 0.14 && seasonAst >= 5;
}

export interface UsageOutContext {
  absentPlayerId: string;
  absentName: string;
  absentUsageShare: number;
}

function usageShareFromLogs(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs).slice(0, 10);
  if (!played.length) return 0;
  const fga = played.reduce((s, g) => s + (g.fga ?? coalescePts(g.pts) * 0.4), 0);
  const mins = played.reduce((s, g) => s + g.minutes, 0);
  return fga / Math.max(1, mins);
}

/** Boost rates when high-usage teammate is out; hub passers keep ast share on return. */
export function applyRoleAdjustedRates(input: {
  playerId: string;
  rates: PerMinuteRates;
  forecast: PlayerMinutesForecast;
  logs: PlayerGameLog[];
  position: string;
  usageOuts: UsageOutContext[];
  hubPasser?: boolean;
}): { rates: PerMinuteRates; notes: string[] } {
  const notes: string[] = [];
  let { pts, reb, ast, threes } = input.rates;
  const usage = usageShareFromLogs(input.logs);
  const hub = input.hubPasser ?? isHubPasser(input.logs, input.position);

  for (const out of input.usageOuts) {
    if (out.absentPlayerId === input.playerId) continue;
    const rel = Math.min(0.25, out.absentUsageShare * 0.35);
    if (rel < 0.02) continue;
    const sameCreation = usage > 0.35 || hub;
    if (sameCreation) {
      pts *= 1 + rel;
      ast *= 1 + rel * (hub ? 1.2 : 0.6);
      threes *= 1 + rel * 0.5;
      notes.push(`${playerLastName(out.absentName)} out → usage +${(rel * 100).toFixed(0)}%`);
    }
    reb *= 1 + rel * 0.3;
  }

  if (hub && input.forecast.situation === "return_ramp") {
    ast *= 1.05;
    notes.push("Hub passer return (assist history)");
  }

  return {
    rates: { pts, reb, ast, threes },
    notes,
  };
}

export function projectFromForecastMinutes(
  rates: PerMinuteRates,
  forecastMinutes: number
): ProjectedStats {
  return projectBaseline(rates, forecastMinutes);
}

export function relativeShareDelta(
  baselineMinutes: number,
  forecastMinutes: number,
  teamTotal = 240
): number {
  if (teamTotal < 1) return 0;
  const b = baselineMinutes / teamTotal;
  const f = forecastMinutes / teamTotal;
  if (b < 1e-6) return f > 0.05 ? 1 : 0;
  return (f - b) / b;
}