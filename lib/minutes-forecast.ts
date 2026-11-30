import type { InjuryEntry, InjuryStatus, PlayerGameLog, PlayerProfile } from "./types.js";
import { projectedMinutes, logsForModelRates } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { isCurrentRotation } from "./rotation.js";
import { teammateReturnProbability } from "./role-risk.js";
import { findInjuryForPlayer } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { playerAbsentInGame } from "./teammate-log-absence.js";

export const TEAM_MINUTES_TOTAL = 240;

export type MinutesSituation = "normal" | "absence_beneficiary" | "return_ramp";

export interface PlayerMinutesForecast {
  playerId: string;
  playerName: string;
  position: string;
  baselineMinutes: number;
  forecastMinutes: number;
  delta: number;
  reasonChain: string[];
  situation: MinutesSituation;
  pPlayTonight: number;
}

function positionGroup(pos: string): "guard" | "wing" | "big" {
  const p = (pos ?? "").toUpperCase();
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  if (p.includes("G") || p === "PG" || p === "SG") return "guard";
  return "wing";
}

function absorbsForOutPosition(
  beneficiary: string,
  absent: string
): boolean {
  const b = positionGroup(beneficiary);
  const a = positionGroup(absent);
  if (b === a) return true;
  if ((b === "big" || b === "wing") && (a === "big" || a === "wing")) return true;
  return false;
}

export function pPlayTonight(
  inj: InjuryEntry | undefined,
  rosterPresent: boolean
): number {
  if (!inj) return rosterPresent ? 1 : 0;
  if (isOutOrDoubtful(inj.status)) return 0;
  if (inj.status === "Available") return 1;
  const p = teammateReturnProbability(inj.status as InjuryStatus);
  return p != null ? p : 1;
}

function baselineMinutesForPlayer(logs: PlayerGameLog[]): number {
  const core = logsForModelRates(logs);
  if (core.length >= 3) return projectedMinutes(core);
  return projectedMinutes(logs);
}

export function missedTeamGamesStreak(logs: PlayerGameLog[], teamGameIds: string[]): number {
  let streak = 0;
  for (const gid of teamGameIds.slice(0, 15)) {
    if (playerAbsentInGame(logs, gid)) streak += 1;
    else break;
  }
  return streak;
}

export function returnRampFactor(gamesMissedBeforeReturn: number, gameNumberSinceReturn = 1): number {
  if (gamesMissedBeforeReturn < 5) return 1;
  if (gameNumberSinceReturn <= 1) return 0.65;
  if (gameNumberSinceReturn === 2) return 0.8;
  return 1;
}

function absentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  const row = logs.find((g) => g.gameId === gameId);
  return !row || row.minutes < 1;
}

/** Historical minute absorption when `absentId` did not play (≥1 without games). */
export function historicalAbsorptionWeights(
  absentId: string,
  beneficiaries: { playerId: string; logs: PlayerGameLog[] }[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): Map<string, number> {
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  const withGames = new Set(absentLogs.filter((g) => g.minutes >= 1).map((g) => g.gameId));
  const weights = new Map<string, number>();

  for (const b of beneficiaries) {
    if (b.playerId === absentId) continue;
    const tmLogs = b.logs;
    const without: number[] = [];
    const withPlay: number[] = [];
    for (const g of tmLogs.slice(0, 30)) {
      if (withGames.has(g.gameId)) withPlay.push(g.minutes);
      else without.push(g.minutes);
    }
    if (without.length < 1) continue;
    const avgW = without.reduce((s, m) => s + m, 0) / without.length;
    const avgWith =
      withPlay.length > 0
        ? withPlay.reduce((s, m) => s + m, 0) / withPlay.length
        : avgW;
    const lift = Math.max(0, avgW - avgWith);
    if (lift > 0.2) weights.set(b.playerId, lift);
  }
  const sum = [...weights.values()].reduce((s, v) => s + v, 0);
  if (sum < 1e-6) return weights;
  for (const [id, w] of weights) weights.set(id, w / sum);
  return weights;
}

function depthPriorWeights(
  samePos: { playerId: string; baseline: number; pPlay: number }[]
): Map<string, number> {
  const weights = new Map<string, number>();
  const pool = samePos.filter((p) => p.pPlay > 0.01 && p.baseline >= 8);
  const sum = pool.reduce((s, p) => s + p.baseline, 0);
  if (sum < 1e-6) return weights;
  for (const p of pool) weights.set(p.playerId, p.baseline / sum);
  return weights;
}

const MAX_PLAYER_MINUTES = 42;

function availableForecasts(
  forecasts: Map<string, PlayerMinutesForecast>
): PlayerMinutesForecast[] {
  return [...forecasts.values()].filter((f) => f.pPlayTonight > 0.01);
}

export function normalizeTeamMinutesTo240(
  forecasts: Map<string, PlayerMinutesForecast>,
  opts?: { teamHasOut?: boolean }
): void {
  for (const f of forecasts.values()) {
    if (f.pPlayTonight < 0.01) {
      f.forecastMinutes = 0;
      f.delta = -f.baselineMinutes;
      continue;
    }
    f.forecastMinutes = Math.min(MAX_PLAYER_MINUTES, Math.max(0, f.forecastMinutes));
  }

  const scaleAvailableTo240 = () => {
    const pool = availableForecasts(forecasts);
    let total = pool.reduce((s, f) => s + f.forecastMinutes, 0);
    if (total < 1) return;

    if (total < TEAM_MINUTES_TOTAL - 0.5) {
      const room = TEAM_MINUTES_TOTAL - total;
      for (const f of pool) {
        const add = total > 0 ? (room * f.forecastMinutes) / total : room / pool.length;
        f.forecastMinutes = Math.min(MAX_PLAYER_MINUTES, f.forecastMinutes + add);
      }
      total = pool.reduce((s, f) => s + f.forecastMinutes, 0);
    }

    if (total > TEAM_MINUTES_TOTAL + 0.5) {
      let excess = total - TEAM_MINUTES_TOTAL;
      const protectedIds = new Set(
        pool.filter((f) => f.situation === "absence_beneficiary").map((f) => f.playerId)
      );
      const trimPool = pool.filter((f) => !protectedIds.has(f.playerId));
      const trimCap = trimPool.reduce(
        (s, f) => s + Math.max(0, f.forecastMinutes - (opts?.teamHasOut ? f.baselineMinutes : 0)),
        0
      );
      if (trimCap > 0.5) {
        for (const f of trimPool) {
          const floor = opts?.teamHasOut ? f.baselineMinutes : 0;
          const headroom = Math.max(0, f.forecastMinutes - floor);
          const take = (excess * headroom) / trimCap;
          f.forecastMinutes = Math.max(floor, f.forecastMinutes - take);
        }
      } else {
        const scale = TEAM_MINUTES_TOTAL / total;
        for (const f of pool) {
          if (protectedIds.has(f.playerId)) continue;
          const floor = opts?.teamHasOut ? f.baselineMinutes : 0;
          const scaled = Math.round(f.forecastMinutes * scale * 10) / 10;
          f.forecastMinutes = Math.max(scaled, floor);
        }
      }
      for (const f of pool) {
        f.forecastMinutes = Math.min(MAX_PLAYER_MINUTES, f.forecastMinutes);
      }
    }
  };

  scaleAvailableTo240();
  scaleAvailableTo240();

  let pool = availableForecasts(forecasts);
  let total = pool.reduce((s, f) => s + f.forecastMinutes, 0);
  if (total < TEAM_MINUTES_TOTAL - 0.01 && pool.length) {
    let room = TEAM_MINUTES_TOTAL - total;
    for (let pass = 0; pass < 8 && room > 0.05; pass++) {
      const cap = pool.reduce((s, f) => s + Math.max(0, MAX_PLAYER_MINUTES - f.forecastMinutes), 0);
      if (cap < 0.01) break;
      for (const f of pool) {
        const head = Math.min(room * ((MAX_PLAYER_MINUTES - f.forecastMinutes) / cap), MAX_PLAYER_MINUTES - f.forecastMinutes);
        if (head > 0) {
          f.forecastMinutes += head;
          room -= head;
        }
      }
    }
  }

  for (const f of forecasts.values()) {
    if (f.pPlayTonight < 0.01) {
      f.forecastMinutes = 0;
    }
    if (f.situation === "absence_beneficiary" && f.forecastMinutes < f.baselineMinutes) {
      f.forecastMinutes = f.baselineMinutes;
    }
    f.delta = Math.round((f.forecastMinutes - f.baselineMinutes) * 10) / 10;
  }
}

export interface TeamMinutesForecastInput {
  teamId: string;
  gameId: string;
  players: Pick<PlayerProfile, "id" | "name" | "position" | "gameLogs">[];
  injuries: InjuryEntry[];
  gameLogsByPlayer: Map<string, PlayerGameLog[]>;
  rosterIds?: Set<string>;
  teamGameIds?: string[];
}

export function buildTeamMinutesForecast(
  input: TeamMinutesForecastInput
): Map<string, PlayerMinutesForecast> {
  const teamInjuries = input.injuries.filter((i) =>
    input.players.some((p) => p.id === i.playerId)
  );
  const teamGameIds =
    input.teamGameIds ??
    [...new Set(input.players.flatMap((p) => p.gameLogs.map((g) => g.gameId)))].slice(0, 20);

  const forecasts = new Map<string, PlayerMinutesForecast>();

  const roster = input.players.filter(
    (p) => !input.rosterIds || input.rosterIds.has(p.id)
  );

  for (const p of roster.length ? roster : input.players) {
    const inj = findInjuryForPlayer(teamInjuries, p);
    const onRoster = !input.rosterIds || input.rosterIds.has(p.id);
    const out = inj != null && isOutOrDoubtful(inj.status);
    const logs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    if (!out && !isCurrentRotation(logs)) continue;
    const pPlay = pPlayTonight(inj, onRoster);
    const baseline = baselineMinutesForPlayer(p.gameLogs);
    forecasts.set(p.id, {
      playerId: p.id,
      playerName: p.name,
      position: p.position,
      baselineMinutes: baseline,
      forecastMinutes: baseline * pPlay,
      delta: 0,
      reasonChain: [],
      situation: "normal",
      pPlayTonight: pPlay,
    });
  }

  for (const inj of teamInjuries) {
    const out = isOutOrDoubtful(inj.status);
    const qPlay = pPlayTonight(inj, true);
    const effectiveOut = out || qPlay < 0.01;
    if (!effectiveOut && inj.status !== "Questionable" && inj.status !== "Probable") continue;
    const absent = forecasts.get(inj.playerId);
    if (!absent) continue;
    const lost =
      out || inj.status === "Doubtful"
        ? absent.baselineMinutes
        : absent.baselineMinutes * (1 - qPlay);
    if (lost < 0.5) continue;
    absent.forecastMinutes = 0;
    absent.pPlayTonight = out ? 0 : qPlay;
    absent.delta = absent.forecastMinutes - absent.baselineMinutes;

    const pos = positionGroup(absent.position);
    const samePos = [...forecasts.entries()]
      .filter(([id, f]) => {
        if (id === inj.playerId || f.pPlayTonight < 0.01) return false;
        if (!absorbsForOutPosition(f.position, absent.position)) return false;
        const logs = input.gameLogsByPlayer.get(id) ?? [];
        return f.baselineMinutes >= 8 && isCurrentRotation(logs);
      })
      .map(([id, f]) => ({
        playerId: id,
        baseline: f.baselineMinutes,
        pPlay: f.pPlayTonight,
        logs: input.gameLogsByPlayer.get(id) ?? [],
      }));

    const hist = historicalAbsorptionWeights(
      inj.playerId,
      samePos.map((s) => ({ playerId: s.playerId, logs: s.logs })),
      input.gameLogsByPlayer
    );
    const weights =
      hist.size > 0 ? hist : depthPriorWeights(samePos);
    const last = playerLastName(inj.playerName ?? absent.playerName);
    const statusLabel = out ? "out" : inj.status.toLowerCase();

    for (const [bid, w] of weights) {
      const f = forecasts.get(bid);
      if (!f || w <= 0) continue;
      const gain = lost * w;
      f.forecastMinutes += gain;
      f.delta = f.forecastMinutes - f.baselineMinutes;
      f.situation = "absence_beneficiary";
      const chain = `${last} ${statusLabel} → +${gain.toFixed(0)} min to ${playerLastName(f.playerName)}`;
      f.reasonChain.push(chain);
    }
  }

  for (const p of input.players) {
    const f = forecasts.get(p.id);
    if (!f || f.pPlayTonight < 0.5) continue;
    const streak = missedTeamGamesStreak(p.gameLogs, teamGameIds);
    if (streak < 5) continue;
    const ramp = returnRampFactor(streak, 1);
    const target = f.baselineMinutes * ramp;
    if (target + 1 < f.forecastMinutes) {
      const take = f.forecastMinutes - target;
      f.forecastMinutes = target;
      f.delta = f.forecastMinutes - f.baselineMinutes;
      f.situation = "return_ramp";
      f.reasonChain.push(`Return ramp (${streak} missed): ${Math.round(ramp * 100)}% minutes`);
      const pos = positionGroup(f.position);
      const peers = [...forecasts.values()].filter(
        (x) =>
          x.playerId !== p.id &&
          x.pPlayTonight > 0.01 &&
          positionGroup(x.position) === pos
      );
      const peerSum = peers.reduce((s, x) => s + x.forecastMinutes, 0);
      for (const peer of peers) {
        if (peerSum < 1) break;
        peer.forecastMinutes += (take * peer.forecastMinutes) / peerSum;
        peer.delta = peer.forecastMinutes - peer.baselineMinutes;
      }
    }
  }

  const teamHasOut = teamInjuries.some((i) => isOutOrDoubtful(i.status));
  if (teamHasOut) {
    for (const f of forecasts.values()) {
      if (f.pPlayTonight > 0.01 && f.situation !== "return_ramp") {
        f.forecastMinutes = Math.max(f.forecastMinutes, f.baselineMinutes);
      }
    }
  }

  normalizeTeamMinutesTo240(forecasts, { teamHasOut });

  if (teamHasOut) {
    for (const f of forecasts.values()) {
      if (f.pPlayTonight > 0.01 && f.situation !== "return_ramp") {
        f.forecastMinutes = Math.max(f.forecastMinutes, f.baselineMinutes);
      }
    }
    normalizeTeamMinutesTo240(forecasts, { teamHasOut });
  }

  if (teamHasOut) {
    for (const f of forecasts.values()) {
      if (f.pPlayTonight > 0.01 && f.situation !== "return_ramp") {
        f.forecastMinutes = Math.max(f.forecastMinutes, f.baselineMinutes);
      }
    }
  }

  for (const f of forecasts.values()) {
    f.delta = Math.round((f.forecastMinutes - f.baselineMinutes) * 10) / 10;
  }

  return forecasts;
}

export function teamMinutesTotal(forecasts: Map<string, PlayerMinutesForecast>): number {
  let t = 0;
  for (const f of forecasts.values()) t += f.forecastMinutes;
  return Math.round(t * 10) / 10;
}