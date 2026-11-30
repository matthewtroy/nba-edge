import type { InjuryEntry, InjuryStatus, PlayerGameLog, PlayerProfile } from "./types.js";
import { projectedMinutes, logsForModelRates } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { isCurrentRotation } from "./rotation.js";
import { teammateReturnProbability } from "./role-risk.js";
import { findInjuryForPlayer } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { playerAbsentInGame } from "./teammate-log-absence.js";
import {
  absorbsAbsentMinutes,
  positionGroup,
  positionOverlapWeight,
} from "./minutes-position.js";
import {
  forecastMinuteCeiling,
  spillMinutesToPeers,
} from "./minutes-ceiling.js";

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

function availableForecasts(
  forecasts: Map<string, PlayerMinutesForecast>
): PlayerMinutesForecast[] {
  return [...forecasts.values()].filter((f) => f.pPlayTonight > 0.01);
}

function ceilingMap(
  forecasts: Map<string, PlayerMinutesForecast>,
  gameLogsByPlayer: Map<string, PlayerGameLog[]>,
  outsByBucket: Map<string, number>
): Map<string, number> {
  const caps = new Map<string, number>();
  for (const [id, f] of forecasts) {
    if (f.pPlayTonight < 0.01) continue;
    const bucket = positionGroup(f.position);
    const nOut = outsByBucket.get(bucket) ?? 0;
    caps.set(
      id,
      forecastMinuteCeiling(gameLogsByPlayer.get(id) ?? [], nOut)
    );
  }
  return caps;
}

export function normalizeTeamMinutesTo240(
  forecasts: Map<string, PlayerMinutesForecast>,
  opts?: {
    teamHasOut?: boolean;
    ceilings?: Map<string, number>;
  }
): void {
  const capFor = (id: string) => opts?.ceilings?.get(id) ?? 40;
  for (const f of forecasts.values()) {
    if (f.pPlayTonight < 0.01) {
      f.forecastMinutes = 0;
      f.delta = -f.baselineMinutes;
      continue;
    }
    f.forecastMinutes = Math.min(capFor(f.playerId), Math.max(0, f.forecastMinutes));
  }

  const scaleAvailableTo240 = () => {
    const pool = availableForecasts(forecasts);
    let total = pool.reduce((s, f) => s + f.forecastMinutes, 0);
    if (total < 1) return;

    if (total < TEAM_MINUTES_TOTAL - 0.5) {
      const room = TEAM_MINUTES_TOTAL - total;
      let addPool = pool.filter((f) => f.situation === "return_ramp" ? false : true);
      // Prefer beneficiaries when topping up, but fall back to all available so total can reach 240.
      const addBase = addPool.reduce((s, f) => s + f.forecastMinutes, 0);
      for (const f of addPool) {
        const add =
          addBase > 0 ? (room * f.forecastMinutes) / addBase : room / addPool.length;
        f.forecastMinutes = Math.min(capFor(f.playerId), f.forecastMinutes + add);
      }
      total = pool.reduce((s, f) => s + f.forecastMinutes, 0);
    }

    if (total > TEAM_MINUTES_TOTAL + 0.5) {
      let excess = total - TEAM_MINUTES_TOTAL;
      const protectedIds = new Set(
        pool
          .filter(
            (f) =>
              f.situation === "absence_beneficiary" || f.situation === "return_ramp"
          )
          .map((f) => f.playerId)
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
        f.forecastMinutes = Math.min(capFor(f.playerId), f.forecastMinutes);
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
      const cap = pool.reduce(
        (s, f) => s + Math.max(0, capFor(f.playerId) - f.forecastMinutes),
        0
      );
      if (cap < 0.01) break;
      for (const f of pool) {
        if (f.situation === "return_ramp") continue;
        const playerCap = capFor(f.playerId);
        const head = Math.min(
          room * ((playerCap - f.forecastMinutes) / cap),
          playerCap - f.forecastMinutes
        );
        if (head > 0) {
          f.forecastMinutes += head;
          room -= head;
        }
      }
    }
  }

  const topUpTo240 = () => {
    const all = availableForecasts(forecasts);
    let totalAll = all.reduce((s, f) => s + f.forecastMinutes, 0);
    if (totalAll >= TEAM_MINUTES_TOTAL - 0.25) return;
    let room = TEAM_MINUTES_TOTAL - totalAll;
    let pool = all.filter(
      (f) =>
        f.situation !== "return_ramp" &&
        (f.situation === "absence_beneficiary" || f.delta > 0.05)
    );
    if (!pool.length) pool = all.filter((f) => f.situation !== "return_ramp");
    for (let pass = 0; pass < 6 && room > 0.05; pass++) {
      const headroom = pool.map((f) => ({
        f,
        head: Math.max(0, capFor(f.playerId) - f.forecastMinutes),
      }));
      const cap = headroom.reduce((s, h) => s + h.head, 0);
      if (cap < 0.01) break;
      for (const { f, head } of headroom) {
        if (head < 0.01) continue;
        const add = Math.min(room * (head / cap), head);
        f.forecastMinutes += add;
        room -= add;
      }
    }
  };

  topUpTo240();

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
  /** Always project minutes (e.g. missed-angle spot subjects). */
  includePlayerIds?: Set<string>;
}

export function buildTeamMinutesForecast(
  input: TeamMinutesForecastInput
): Map<string, PlayerMinutesForecast> {
  const teamInjuries = input.injuries.filter((i) =>
    input.players.some((p) => p.id === i.playerId)
  );
  const teamGameIds =
    input.teamGameIds ??
    (() => {
      // True team schedule: gameIds seen on ≥2 roster players (avoids false return ramps).
      const counts = new Map<string, { n: number; date: string }>();
      for (const p of input.players) {
        const seen = new Set<string>();
        for (const g of p.gameLogs) {
          if (seen.has(g.gameId)) continue;
          seen.add(g.gameId);
          const cur = counts.get(g.gameId) ?? { n: 0, date: g.date ?? "" };
          cur.n += 1;
          if ((g.date ?? "") > cur.date) cur.date = g.date ?? "";
          counts.set(g.gameId, cur);
        }
      }
      return [...counts.entries()]
        .filter(([, v]) => v.n >= 2)
        .sort((a, b) => b[1].date.localeCompare(a[1].date))
        .map(([id]) => id)
        .slice(0, 20);
    })();

  const forecasts = new Map<string, PlayerMinutesForecast>();

  if (input.rosterIds) {
    for (const p of input.players) {
      if (!input.rosterIds.has(p.id)) {
        throw new Error(
          `minutes forecast: player ${p.id} (${p.name}) not on team roster`
        );
      }
    }
  }
  const roster = input.players;

  for (const p of roster) {
    const inj = findInjuryForPlayer(teamInjuries, p);
    const onRoster = !input.rosterIds || input.rosterIds.has(p.id);
    const out = inj != null && isOutOrDoubtful(inj.status);
    const logs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    if (!out && !isCurrentRotation(logs) && !input.includePlayerIds?.has(p.id)) continue;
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

  const outsByBucket = new Map<string, number>();
  for (const inj of teamInjuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const ab = forecasts.get(inj.playerId);
    if (!ab) continue;
    const bucket = positionGroup(ab.position);
    outsByBucket.set(bucket, (outsByBucket.get(bucket) ?? 0) + 1);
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

    const absentBucket = positionGroup(absent.position);
    const bucketOuts = outsByBucket.get(absentBucket) ?? 1;
    const samePos = [...forecasts.entries()]
      .filter(([id, f]) => {
        if (id === inj.playerId || f.pPlayTonight < 0.01) return false;
        if (!absorbsAbsentMinutes(f.position, absent.position)) return false;
        if (positionOverlapWeight(f.position, absent.position) < 0.25) return false;
        const logs = input.gameLogsByPlayer.get(id) ?? [];
        return f.baselineMinutes >= 8 && isCurrentRotation(logs);
      })
      .map(([id, f]) => ({
        playerId: id,
        baseline: f.baselineMinutes,
        pPlay: f.pPlayTonight,
        logs: input.gameLogsByPlayer.get(id) ?? [],
        position: f.position,
      }));

    const hist = historicalAbsorptionWeights(
      inj.playerId,
      samePos.map((s) => ({ playerId: s.playerId, logs: s.logs })),
      input.gameLogsByPlayer
    );
    const depth = depthPriorWeights(samePos);
    const weights = new Map<string, number>();
    for (const s of samePos) {
      const hw = hist.get(s.playerId) ?? 0;
      const dw = depth.get(s.playerId) ?? 0;
      const ow = positionOverlapWeight(s.position, absent.position);
      const w = hw > 0 ? hw * ow : dw * ow;
      if (w > 0) weights.set(s.playerId, (weights.get(s.playerId) ?? 0) + w);
    }
    const wSum = [...weights.values()].reduce((s, v) => s + v, 0);
    if (wSum > 0) {
      for (const [id, w] of weights) weights.set(id, w / wSum);
    }
    const last = playerLastName(inj.playerName ?? absent.playerName);
    const statusLabel = out ? "out" : inj.status.toLowerCase();

    let unallocated = 0;
    for (const [bid, w] of weights) {
      const f = forecasts.get(bid);
      if (!f || w <= 0) continue;
      const gain = lost * w;
      const logs = input.gameLogsByPlayer.get(bid) ?? [];
      const ceiling = forecastMinuteCeiling(logs, bucketOuts);
      const room = Math.max(0, ceiling - f.forecastMinutes);
      const applied = Math.min(gain, room);
      const spill = gain - applied;
      f.forecastMinutes += applied;
      f.delta = f.forecastMinutes - f.baselineMinutes;
      if (applied > 0.05) {
        f.situation = "absence_beneficiary";
        const chain = `${last} ${statusLabel} → +${applied.toFixed(0)} min to ${playerLastName(f.playerName)}`;
        f.reasonChain.push(chain);
      }
      unallocated += spill;
    }
    if (unallocated > 0.2) {
      const spillMap = spillMinutesToPeers({
        spill: unallocated,
        position: absent.position,
        absentPosition: absent.position,
        peers: samePos
          .filter((s) => (weights.get(s.playerId) ?? 0) > 0)
          .map((s) => {
            const f = forecasts.get(s.playerId)!;
            return {
              playerId: s.playerId,
              position: s.position,
              forecastMinutes: f.forecastMinutes,
              baselineMinutes: f.baselineMinutes,
              logs: s.logs,
              sameBucketOutCount: bucketOuts,
            };
          }),
      });
      for (const [pid, add] of spillMap) {
        const f = forecasts.get(pid);
        if (!f || add < 0.05) continue;
        f.forecastMinutes += add;
        f.delta = f.forecastMinutes - f.baselineMinutes;
        f.situation = "absence_beneficiary";
        f.reasonChain.push(
          `${last} ${statusLabel} spill → +${add.toFixed(0)} min to ${playerLastName(f.playerName)}`
        );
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

  const ceilings = ceilingMap(forecasts, input.gameLogsByPlayer, outsByBucket);
  normalizeTeamMinutesTo240(forecasts, { teamHasOut, ceilings });

  if (teamHasOut) {
    for (const f of forecasts.values()) {
      if (f.pPlayTonight > 0.01 && f.situation !== "return_ramp") {
        f.forecastMinutes = Math.max(f.forecastMinutes, f.baselineMinutes);
      }
    }
    const ceilings = ceilingMap(forecasts, input.gameLogsByPlayer, outsByBucket);
  normalizeTeamMinutesTo240(forecasts, { teamHasOut, ceilings });
  }

  if (teamHasOut) {
    for (const f of forecasts.values()) {
      if (f.pPlayTonight > 0.01 && f.situation !== "return_ramp") {
        f.forecastMinutes = Math.max(f.forecastMinutes, f.baselineMinutes);
      }
    }
  }

  const applyReturnRamps = () => {
    for (const p of input.players) {
      const f = forecasts.get(p.id);
      if (!f || f.pPlayTonight < 0.5) continue;
      // Count return games at head of schedule, then absences before return.
      let gameNumber = 0;
      let idx = 0;
      while (idx < teamGameIds.length && !playerAbsentInGame(p.gameLogs, teamGameIds[idx]!)) {
        gameNumber += 1;
        idx += 1;
      }
      let streak = 0;
      while (idx < teamGameIds.length && playerAbsentInGame(p.gameLogs, teamGameIds[idx]!)) {
        streak += 1;
        idx += 1;
      }
      // Tonight is the next game after any return games already in logs.
      let tonightGame = gameNumber + 1;
      if (gameNumber === 0) {
        streak = missedTeamGamesStreak(p.gameLogs, teamGameIds);
        tonightGame = 1;
      }
      if (streak < 5) continue;
      const ramp = returnRampFactor(streak, Math.max(1, tonightGame));
      const coreLen = logsForModelRates(p.gameLogs).length;
      // Long absence + thin season sample → pre-absence proxy (~34).
      const preAbsence =
        coreLen >= 5
          ? f.baselineMinutes
          : Math.max(f.baselineMinutes, streak >= 10 ? 34 : f.baselineMinutes);
      let target = preAbsence * ramp;
      // Long absences: keep first-return band ~22–26 even when sample baseline is low.
      if (streak >= 10 && tonightGame <= 2) {
        target = Math.min(26, Math.max(22, target));
      }
      if (f.situation === "return_ramp" && Math.abs(f.forecastMinutes - target) < 0.5) continue;
      if (
        Math.abs(f.forecastMinutes - target) >= 0.5 &&
        (target + 0.5 < f.forecastMinutes || streak >= 10)
      ) {
        const take = Math.max(0, f.forecastMinutes - target);
        f.forecastMinutes = target;
        f.delta = f.forecastMinutes - f.baselineMinutes;
        f.situation = "return_ramp";
        if (!f.reasonChain.some((c) => /return ramp/i.test(c))) {
          f.reasonChain.push(
            `Return ramp (${streak} missed, game ${Math.max(1, tonightGame)}): ${Math.round(ramp * 100)}% minutes`
          );
        }
        if (take > 0.5) {
          const pos = positionGroup(f.position);
          const peers = [...forecasts.values()].filter(
            (x) =>
              x.playerId !== p.id &&
              x.pPlayTonight > 0.01 &&
              x.situation !== "return_ramp" &&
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
    }
  };

  applyReturnRamps();
  // Keep baseline floors for available players — never strip to zero to fund ceilings.
  normalizeTeamMinutesTo240(forecasts, { teamHasOut: true, ceilings });
  applyReturnRamps();

  const ceilingsFinal = ceilingMap(forecasts, input.gameLogsByPlayer, outsByBucket);
  for (const f of forecasts.values()) {
    if (f.pPlayTonight < 0.01) continue;
    const bucket = positionGroup(f.position);
    let cap = ceilingsFinal.get(f.playerId) ??
      forecastMinuteCeiling(
        input.gameLogsByPlayer.get(f.playerId) ?? [],
        outsByBucket.get(bucket) ?? 0
      );
    // Thin return sample: allow ramp band up to 26 even if season-max ceiling is low.
    if (f.situation === "return_ramp") {
      cap = Math.max(cap, Math.min(26, f.forecastMinutes));
    }
    f.forecastMinutes = Math.min(f.forecastMinutes, cap);
  }

  enforceAvailableRotationFloor(forecasts, input);
  const ceilingsAfterFloor = ceilingMap(forecasts, input.gameLogsByPlayer, outsByBucket);
  normalizeTeamMinutesTo240(forecasts, { teamHasOut: true, ceilings: ceilingsAfterFloor });
  enforceAvailableRotationFloor(forecasts, input);

  for (const f of forecasts.values()) {
    f.delta = Math.round((f.forecastMinutes - f.baselineMinutes) * 10) / 10;
  }

  return forecasts;
}

/**
 * Available rotation players (≥8 mpg recent, pPlay) must not fall below 50% baseline
 * without a stated reason; never emit 0 — clamp + log, or throw if still zero.
 */
export function enforceAvailableRotationFloor(
  forecasts: Map<string, PlayerMinutesForecast>,
  input: TeamMinutesForecastInput
): void {
  const violations: string[] = [];
  for (const f of forecasts.values()) {
    if (f.pPlayTonight < 0.01) continue;
    const logs = input.gameLogsByPlayer.get(f.playerId) ?? [];
    if (!isCurrentRotation(logs) && !input.includePlayerIds?.has(f.playerId)) continue;
    if (f.baselineMinutes < 8) continue;
    const floor = 0.5 * f.baselineMinutes;
    const hasReason =
      f.reasonChain.length > 0 ||
      f.situation === "return_ramp" ||
      f.situation === "absence_beneficiary";
    if (f.forecastMinutes + 0.05 >= floor) continue;
    if (!hasReason || f.forecastMinutes < 0.5) {
      const clamped = Math.max(floor, f.situation === "return_ramp" ? f.forecastMinutes : floor);
      console.warn(
        `minutes forecast: ${f.playerName} (${f.playerId}) ${f.forecastMinutes.toFixed(1)} < 50% baseline ${f.baselineMinutes.toFixed(1)}; clamping to ${clamped.toFixed(1)}`
      );
      f.forecastMinutes = clamped;
      if (!f.reasonChain.some((c) => /rotation floor/i.test(c))) {
        f.reasonChain.push(`Rotation floor: held ≥50% baseline (${floor.toFixed(0)} min)`);
      }
    }
    if (f.forecastMinutes < 0.5 && f.pPlayTonight > 0.01) {
      violations.push(`${f.playerName} still ${f.forecastMinutes.toFixed(1)} min`);
    }
  }
  if (violations.length) {
    throw new Error(
      `minutes forecast: zero/near-zero available rotation players: ${violations.join("; ")}`
    );
  }
}

export function teamMinutesTotal(forecasts: Map<string, PlayerMinutesForecast>): number {
  let t = 0;
  for (const f of forecasts.values()) t += f.forecastMinutes;
  return Math.round(t * 10) / 10;
}