import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "./types.js";
import { coalescePts } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates, perMinuteRates } from "./baseline.js";
import { WINSOR_PERCENTILE } from "./rate-window.js";
import { playerLastName } from "./player-last-name.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { isNewAbsenceForBeneficiary } from "./absence-baked.js";
import type { InjuryStatusHistoryFile } from "./injury-status-history-ui.js";
import { resolveBaselineInjuryStatus } from "./injury-status-scope.js";
import { injuryBoostScaleForMarket } from "./settled-leg-calibration-model.js";
import type { Market } from "./types.js";

export const POOL_THRESH_REB = 8;
export const POOL_THRESH_REB_SINGLE_BIG = 6;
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
  const perGame = played.map((g) => (stat === "pts" ? coalescePts(g.pts) : stat === "reb" ? g.reb : g.ast) / Math.max(1, g.minutes));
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
  injuryStatusHistory?: InjuryStatusHistoryFile | null;
  priorSlatesByScope?: Map<string, InjuryEntry>;
}): StatPoolAngle[] {
  const priorScope = input.priorSlatesByScope ?? new Map<string, InjuryEntry>();
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  if (outs.length < 1) return [];

  const outIds = new Set(outs.map((o) => o.playerId));
  const available = input.players.filter((p) => !outIds.has(p.id));
  if (!available.length) return [];

  const angles: StatPoolAngle[] = [];

  const rebMates = available.filter((p) => positionGroup(p.position) === "big");
  const rebThreshold =
    rebMates.length <= 1 ? POOL_THRESH_REB_SINGLE_BIG : POOL_THRESH_REB;

  const newOutsForBeneficiary = (
    beneficiaryId: string,
    beneficiaryLogs: PlayerGameLog[]
  ): InjuryEntry[] =>
    outs.filter((inj) => {
      const absentLogs =
        input.gameLogsByPlayer.get(inj.playerId) ??
        input.players.find((p) => p.id === inj.playerId)?.gameLogs ??
        [];
      if (!isNewAbsenceForBeneficiary(absentLogs, beneficiaryLogs)) return false;
      const baseline = resolveBaselineInjuryStatus(inj, {
        previousOnSlate: new Map(),
        priorSlatesByScope: priorScope,
        history: input.injuryStatusHistory,
      });
      if (baseline === inj.status) return false;
      return true;
    });

  const poolForBeneficiary = (
    relevant: InjuryEntry[],
    stat: "reb" | "ast" | "pts"
  ): number => {
    let pool = 0;
    for (const inj of relevant) {
      const prof = input.players.find((p) => p.id === inj.playerId);
      if (!prof) continue;
      if (stat === "reb") {
        pool += statPerGame(inj.playerId, input.rates, input.adjusted, "reb");
        continue;
      }
      const logs = input.gameLogsByPlayer.get(inj.playerId) ?? prof.gameLogs;
      const r = input.rates.get(inj.playerId) ?? perMinuteRates(logs);
      const mins = input.adjusted.get(inj.playerId)?.minutes ?? 24;
      if (!r) continue;
      if (stat === "ast") pool += r.ast * mins;
      else {
        const fgaPm =
          logs.slice(0, 10).reduce((s, g) => s + (g.fga ?? coalescePts(g.pts) * 0.45), 0) /
          Math.max(1, logs.slice(0, 10).reduce((s, g) => s + g.minutes, 0));
        pool += fgaPm * mins;
      }
    }
    return pool;
  };

  const distributeOne = (
    p: PlayerProfile,
    market: "reb" | "ast" | "pts",
    pool: number,
    label: string
  ) => {
    const cur = input.adjusted.get(p.id);
    const r = input.rates.get(p.id);
    if (!cur || !r || cur.minutes < 8) return;
    let boost = pool * 0.85;
    const logs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    const cappedPm = capRatePerMin(market, logs, r[market] + boost / Math.max(1, cur.minutes));
    boost = Math.max(0, (cappedPm - r[market]) * cur.minutes);
    boost *= injuryBoostScaleForMarket(market as Market);
    if (boost < 0.15) return;
    cur[market] += boost;
    input.adjusted.set(p.id, cur);
    const arr = input.reasons.get(p.id) ?? [];
    const line = `${label} out: ~${pool.toFixed(0)} ${market}/game to redistribute; ${playerLastName(p.name)} projected +${boost.toFixed(1)} ${market}`;
    if (!arr.includes(line)) arr.push(line);
    input.reasons.set(p.id, arr);
    angles.push({ playerId: p.id, market, text: line, boost });
  };

  for (const p of available) {
    const benLogs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    const relevant = newOutsForBeneficiary(p.id, benLogs);
    if (!relevant.length) continue;
    const names = relevant
      .map((inj) => playerLastName(inj.playerName ?? inj.playerId))
      .slice(0, 3)
      .join(" + ");

    const poolReb = poolForBeneficiary(relevant, "reb");
    if (positionGroup(p.position) === "big" && poolReb >= rebThreshold) {
      distributeOne(p, "reb", poolReb, names);
    }

    const poolAst = poolForBeneficiary(relevant, "ast");
    if (poolAst >= POOL_THRESH_AST) {
      distributeOne(p, "ast", poolAst, names);
    }

    const poolPts = poolForBeneficiary(relevant, "pts");
    if (poolPts >= POOL_THRESH_FGA) {
      distributeOne(p, "pts", poolPts, names);
    }
  }

  return angles;
}