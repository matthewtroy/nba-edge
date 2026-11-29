import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates, perMinuteRates } from "./baseline.js";
import { WINSOR_PERCENTILE } from "./rate-window.js";
import { playerLastName } from "./player-last-name.js";
import { isOutOrDoubtful } from "./injury-match.js";

export const POOL_THRESH_REB = 8;
export const POOL_THRESH_FGA = 12;
export const POOL_THRESH_AST = 5;
const RATE_CAP_MULT = 1.25;

function positionGroup(pos: string): "guard" | "wing" | "big" {
  const p = (pos ?? "").toUpperCase();
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  if (p.includes("G") || p === "PG" || p === "SG") return "guard";
  return "wing";
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx]!;
}

function capRatePerMin(
  stat: "pts" | "reb" | "ast",
  logs: PlayerGameLog[],
  proposedRate: number
): number {
  const played = logsForModelRates(logs);
  if (played.length < 3) return proposedRate;
  const perGame = played.map((g) => (stat === "pts" ? g.pts : stat === "reb" ? g.reb : g.ast) / Math.max(1, g.minutes));
  const cap = percentile(perGame, WINSOR_PERCENTILE) * RATE_CAP_MULT;
  return Math.min(proposedRate, cap);
}

function statPerGame(
  playerId: string,
  rates: Map<string, PerMinuteRates>,
  adjusted: Map<string, ProjectedStats>,
  stat: "reb" | "ast" | "pts"
): number {
  const r = rates.get(playerId);
  const mins = adjusted.get(playerId)?.minutes ?? 0;
  if (!r || mins < 1) return 0;
  if (stat === "reb") return r.reb * mins;
  if (stat === "ast") return r.ast * mins;
  const fga = (r as PerMinuteRates & { fga?: number }).fga;
  if (fga != null) return fga * mins;
  return r.pts * mins * 2.2;
}

export type StatPoolAngle = {
  playerId: string;
  market: "reb" | "ast" | "pts";
  text: string;
  boost: number;
};

export function applyCombinedAbsentStatPools(input: {
  players: PlayerProfile[];
  injuries: InjuryEntry[];
  adjusted: Map<string, ProjectedStats>;
  rates: Map<string, PerMinuteRates>;
  gameLogsByPlayer: Map<string, PlayerGameLog[]>;
  reasons: Map<string, string[]>;
}): StatPoolAngle[] {
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  if (outs.length < 1) return [];

  const outIds = new Set(outs.map((o) => o.playerId));
  const available = input.players.filter((p) => !outIds.has(p.id));
  if (!available.length) return [];

  let poolReb = 0;
  let poolFga = 0;
  let poolAst = 0;
  const outNames: string[] = [];

  for (const inj of outs) {
    const prof = input.players.find((p) => p.id === inj.playerId);
    if (!prof) continue;
    outNames.push(playerLastName(inj.playerName ?? prof.name) || "teammate");
    poolReb += statPerGame(inj.playerId, input.rates, input.adjusted, "reb");
    const logs = input.gameLogsByPlayer.get(inj.playerId) ?? prof.gameLogs;
    const r = input.rates.get(inj.playerId) ?? perMinuteRates(logs);
    const mins = input.adjusted.get(inj.playerId)?.minutes ?? 24;
    if (r) {
      poolAst += r.ast * mins;
      const fgaPm =
        logs.slice(0, 10).reduce((s, g) => s + (g.fga ?? g.pts * 0.45), 0) /
        Math.max(1, logs.slice(0, 10).reduce((s, g) => s + g.minutes, 0));
      poolFga += fgaPm * mins;
    }
  }

  const angles: StatPoolAngle[] = [];
  const label = outNames.slice(0, 3).join(" + ");

  const distribute = (
    market: "reb" | "ast" | "pts",
    pool: number,
    threshold: number,
    posFilter?: (p: PlayerProfile) => boolean
  ) => {
    if (pool < threshold) return;
    const poolMates = available.filter(posFilter ?? (() => true));
  const weightSum = poolMates.reduce((s, p) => {
      const cur = input.adjusted.get(p.id);
      return s + Math.max(0, cur?.minutes ?? 0);
    }, 0);
    if (weightSum < 1) return;

    for (const p of poolMates) {
      const cur = input.adjusted.get(p.id);
      const r = input.rates.get(p.id);
      if (!cur || !r || cur.minutes < 8) continue;
      const w = cur.minutes / weightSum;
      const rawBoost = pool * w * 0.85;
      let boost = rawBoost;
      const logs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
      const cappedPm = capRatePerMin(market, logs, r[market] + boost / Math.max(1, cur.minutes));
      boost = Math.max(0, (cappedPm - r[market]) * cur.minutes);
      if (boost < 0.15) continue;
      cur[market] += boost;
      input.adjusted.set(p.id, cur);
      const arr = input.reasons.get(p.id) ?? [];
      const line = `${label} out: ~${pool.toFixed(0)} ${market}/game to redistribute; ${playerLastName(p.name)} projected +${boost.toFixed(1)} ${market}`;
      if (!arr.includes(line)) arr.push(line);
      input.reasons.set(p.id, arr);
      angles.push({ playerId: p.id, market, text: line, boost });
    }
  };

  if (poolReb >= POOL_THRESH_REB) {
    distribute("reb", poolReb, POOL_THRESH_REB, (p) => positionGroup(p.position) === "big");
  }
  if (poolAst >= POOL_THRESH_AST) {
    distribute("ast", poolAst, POOL_THRESH_AST);
  }
  if (poolFga >= POOL_THRESH_FGA) {
    distribute("pts", poolFga, POOL_THRESH_FGA);
  }

  return angles;
}