import type { InjuryEntry, InjuryStatus, PlayerGameLog, PlayerProfile } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates } from "./baseline.js";
import { isMeaningfulRotation } from "./rotation.js";
import type { TeamContext } from "./injury-redistribution.js";
import { playerLastName } from "./player-last-name.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "./injury-match.js";
import { NBA_SEASON_OPENING_UTC } from "./pricing-config.js";
import { sharePlayedLast5, teammateReturnProbability } from "./role-risk.js";
import {
  absentInBeneficiaryLast10,
  expectedReturnerPPlay,
  isSeasonRegular,
  missedInLast10FromTeamLogs,
  sharePlayedLast5TeamGames,
  teamGamesChronological,
} from "./teammate-log-absence.js";
import {
  absorptionWeightsForReturner,
  avgStatLine,
  contradictedStatAdjustment,
  pairSampleMeta,
  type StatLine,
} from "./returning-teammate-evidence.js";

export interface ReturningTeammateEffect {
  returningId: string;
  returningName: string;
  pPlay: number;
  /** Share of beneficiary's last 10 team games where returner did not play (0–1). */
  shareWithout: number;
  /** Games returner missed in beneficiary's recent team window (for copy). */
  gamesMissed?: number;
}

export interface PlayerReturnContext {
  effects: ReturningTeammateEffect[];
  /** 0–1 emphasis on games *with* returners (for log / hit-rate reweight). */
  towardWithBlend: number;
  minutesDropPct?: number;
  /** Per returner: game ids they played in. */
  returningPlayedGameIds: Set<string>[];
}

const NEGATIVE_BACK = /back(?: \(\d+ games missed\))?:\s*fewer .+ expected/i;

function gamesThisSeason(logs: PlayerGameLog[]): number {
  return logsForModelRates(logs).length;
}

export function missedInLast10(logs: PlayerGameLog[]): number {
  const recent = [...logs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  return recent.filter((g) => g.minutes < 1).length;
}

export function consecutiveMissedStreak(logs: PlayerGameLog[]): number {
  const recent = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let n = 0;
  for (const g of recent) {
    if (g.minutes >= 1) break;
    n += 1;
  }
  return n;
}

export function expectedTonightPPlay(
  playerId: string,
  injuries: InjuryEntry[],
  playerName?: string,
  teamId?: string
): number {
  const inj = findInjuryForPlayer(injuries, {
    id: playerId,
    name: playerName ?? "",
    teamId,
  });
  if (!inj) return 1;
  if (isOutOrDoubtful(inj.status)) return 0;
  if (inj.status === "Available") return 1;
  const p = teammateReturnProbability(inj.status);
  return p ?? 1;
}

export function isReturningWithHistory(
  player: PlayerProfile,
  injuries: InjuryEntry[],
  teamLogs?: {
    gameLogsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIds: string[];
  }
): { active: boolean; pPlay: number } {
  if (!isMeaningfulRotation(player.gameLogs)) {
    return { active: false, pPlay: 0 };
  }
  const missed = teamLogs
    ? missedInLast10FromTeamLogs(
        player.gameLogs,
        teamLogs.gameLogsByPlayer,
        teamLogs.teamPlayerIds
      )
    : missedInLast10(player.gameLogs);
  if (missed < 3) return { active: false, pPlay: 0 };
  const pPlay = expectedTonightPPlay(player.id, injuries, player.name, player.teamId);
  if (pPlay < 0.01) return { active: false, pPlay: 0 };
  return { active: true, pPlay };
}

export function detectReturningPlayerIds(
  players: PlayerProfile[],
  injuries: InjuryEntry[]
): Set<string> {
  const ids = new Set<string>();
  for (const p of players) {
    const { active } = isReturningWithHistory(p, injuries);
    if (active) ids.add(p.id);
  }
  return ids;
}

function applyEvStatAdj(
  cur: ProjectedStats,
  key: "pts" | "reb" | "ast",
  rawAdj: number,
  shrink: number
): number {
  const applied = rawAdj * shrink;
  const cap = cur[key] * 0.25;
  const clipped =
    applied >= 0 ? Math.min(applied, cap) : Math.max(applied, cap > 0 ? -cap : applied);
  const minMove = 0.1;
  if (Math.abs(clipped) < minMove) return 0;
  cur[key] += clipped;
  return clipped;
}

function applyEvStatAdjMaybe(
  cur: ProjectedStats,
  key: "pts" | "reb" | "ast",
  evWeight: number,
  diff: number,
  withLine: StatLine,
  withoutLine: StatLine,
  shrink: number
): number {
  if (contradictedStatAdjustment(evWeight, key, withLine, withoutLine, diff)) return 0;
  return applyEvStatAdj(cur, key, evWeight * diff, shrink);
}

const ROLE_RISK_MAY_RETURN = /^role risk: .+ may return$/i;

function pushNegativeBack(
  map: Map<string, string[]>,
  playerId: string,
  lastName: string,
  detail = "shots/minutes",
  gamesMissed?: number
): void {
  const miss =
    gamesMissed != null && gamesMissed >= 3
      ? ` (${gamesMissed} games missed)`
      : "";
  const line = `${lastName} back${miss}: fewer ${detail} expected`;
  const arr = map.get(playerId) ?? [];
  if (arr.length < 3 && !arr.some((r) => NEGATIVE_BACK.test(r))) arr.push(line);
  map.set(playerId, arr);
}

export function returningTeammateSampleNote(
  gamesMissed: number,
  withCount?: number,
  withoutCount?: number
): string | null {
  const thin =
    (withCount != null && withCount < 3) ||
    (withoutCount != null && withoutCount < 3) ||
    gamesMissed < 3;
  if (thin) return "Thin sample with/without teammate";
  if (gamesMissed === 1) return "1 game teammate missed";
  return `${gamesMissed} games teammate missed`;
}

function pushPositiveRoleNote(
  map: Map<string, string[]>,
  playerId: string,
  lastName: string,
  status: InjuryStatus,
  stat: "pts" | "reb" | "ast",
  delta: number,
  gamesMissed?: number
): void {
  const sample = gamesMissed != null ? returningTeammateSampleNote(gamesMissed) : null;
  const line = sample
    ? `${lastName} ${status.toLowerCase()} → +${delta.toFixed(1)} ${stat} (${sample})`
    : `${lastName} ${status.toLowerCase()} → +${delta.toFixed(1)} ${stat}`;
  const arr = map.get(playerId) ?? [];
  if (arr.length < 3 && !arr.some((r) => r === line)) arr.push(line);
  map.set(playerId, arr);
}

export function pushNoHistoryRoleRisk(
  map: Map<string, string[]>,
  playerId: string,
  lastName: string
): void {
  const line = `Role risk: ${lastName} may return`;
  const arr = map.get(playerId) ?? [];
  if (arr.length < 3 && !arr.some((r) => ROLE_RISK_MAY_RETURN.test(r))) arr.push(line);
  map.set(playerId, arr);
}

/** Q/D/P and not-on-report returners with history: EV adjust + negative back copy. */
export function applyReturningTeammateWithHistory(
  team: TeamContext,
  _base: Map<string, ProjectedStats>,
  _rates: Map<string, PerMinuteRates>,
  adjusted: Map<string, ProjectedStats>,
  reasons: Map<string, string[]>,
  returnContext: Map<string, PlayerReturnContext>
): void {
  const teamPlayerIds = team.players.map((p) => p.id);
  const teamGames = teamGamesChronological(team.gameLogsByPlayer, teamPlayerIds);

  for (const injured of team.players) {
    if (!isSeasonRegular(injured.gameLogs)) continue;
    const pPlay = expectedReturnerPPlay(injured, team.injuries);
    if (pPlay < 0.01) continue;

    const injLogs = team.gameLogsByPlayer.get(injured.id) ?? [];
    const injuredGameIds = new Set(
      injLogs.filter((g) => g.minutes >= 1).map((g) => g.gameId)
    );
    const sharePlayed = sharePlayedLast5TeamGames(injLogs, teamGames);
    const evWeight = pPlay - sharePlayed;
    if (Math.abs(evWeight) < 0.01) continue;

    const inj = findInjuryForPlayer(team.injuries, injured);
    const status: InjuryStatus = inj?.status ?? "Available";
    const last = playerLastName(injured.name) || "Teammate";

    for (const tm of team.players) {
      if (tm.id === injured.id) continue;
      const cur = adjusted.get(tm.id);
      if (!cur || cur.minutes < 12) continue;

      const tmLogs = team.gameLogsByPlayer.get(tm.id) ?? [];
      if (absentInBeneficiaryLast10(tmLogs, injLogs) < 3) continue;

      const withGames = tmLogs.filter((g) => injuredGameIds.has(g.gameId) && g.minutes >= 1);
      const withoutGames = tmLogs.filter((g) => !injuredGameIds.has(g.gameId) && g.minutes >= 1);
      if (!withGames.length || !withoutGames.length) continue;

      const shareWithout = withoutGames.length / (withGames.length + withoutGames.length);
      const gamesMissed = missedInLast10(injLogs);
      const ctx: ReturningTeammateEffect = {
        returningId: injured.id,
        returningName: injured.name,
        pPlay,
        shareWithout,
        gamesMissed,
      };
      const bag = returnContext.get(tm.id) ?? {
        effects: [],
        towardWithBlend: 0,
        returningPlayedGameIds: [],
      };
      bag.effects.push(ctx);
      bag.towardWithBlend = Math.min(
        1,
        bag.towardWithBlend + evWeight * shareWithout * 0.5
      );
      bag.returningPlayedGameIds.push(injuredGameIds);
      returnContext.set(tm.id, bag);

      const withLine = avgStatLine(withGames);
      const withoutLine = avgStatLine(withoutGames);
      const sample = pairSampleMeta(withGames.length, withoutGames.length, gamesMissed);
      const shrink = sample.shrink;

      const ptsDiff = withLine.pts - withoutLine.pts;
      const rebDiff = withLine.reb - withoutLine.reb;
      const astDiff = withLine.ast - withoutLine.ast;
      const minDiff = withLine.minutes - withoutLine.minutes;
      const fgaDiff = withLine.fga - withoutLine.fga;

      const ptsAdj = applyEvStatAdjMaybe(
        cur,
        "pts",
        evWeight,
        ptsDiff,
        withLine,
        withoutLine,
        shrink
      );
      const rebAdj = applyEvStatAdjMaybe(
        cur,
        "reb",
        evWeight,
        rebDiff,
        withLine,
        withoutLine,
        shrink
      );
      const astAdj = applyEvStatAdjMaybe(
        cur,
        "ast",
        evWeight,
        astDiff,
        withLine,
        withoutLine,
        shrink
      );
      let minRaw = 0;
      if (!contradictedStatAdjustment(evWeight, "minutes", withLine, withoutLine, minDiff)) {
        minRaw = evWeight * minDiff * shrink;
        if (Math.abs(minRaw) >= 0.5) {
          cur.minutes = Math.max(8, cur.minutes + minRaw);
        }
      }
      adjusted.set(tm.id, cur);

      const gm = gamesMissed;

      if (ptsAdj <= -0.3 || rebAdj <= -0.5 || astAdj <= -0.5 || minRaw <= -1) {
        const parts: string[] = [];
        if (minRaw <= -1) parts.push("minutes");
        if (astAdj <= -0.5) parts.push("assists");
        if ((ptsAdj <= -0.3 || fgaDiff <= -1) && parts.length < 2) parts.push("shots");
        if (rebAdj <= -0.5 && parts.length < 2) parts.push("rebounds");
        pushNegativeBack(
          reasons,
          tm.id,
          last,
          parts.length ? parts.join("/") : "shots/minutes",
          gm
        );
      } else if (!sample.thinNote) {
        if (
          ptsAdj >= 0.3 &&
          withoutLine.pts > withLine.pts + 0.2 &&
          !contradictedStatAdjustment(evWeight, "pts", withLine, withoutLine, ptsDiff)
        ) {
          pushPositiveRoleNote(reasons, tm.id, last, status, "pts", ptsAdj, gm);
        } else if (
          rebAdj >= 0.5 &&
          withoutLine.reb > withLine.reb + 0.2 &&
          !contradictedStatAdjustment(evWeight, "reb", withLine, withoutLine, rebDiff)
        ) {
          pushPositiveRoleNote(reasons, tm.id, last, status, "reb", rebAdj, gm);
        } else if (
          astAdj >= 0.5 &&
          withoutLine.ast > withLine.ast + 0.2 &&
          !contradictedStatAdjustment(evWeight, "ast", withLine, withoutLine, astDiff)
        ) {
          pushPositiveRoleNote(reasons, tm.id, last, status, "ast", astAdj, gm);
        }
      }
      if (sample.thinNote && (reasons.get(tm.id) ?? []).length < 4) {
        const arr = reasons.get(tm.id) ?? [];
        const hint = `${last} return — ${sample.thinNote}`;
        if (!arr.some((r) => r.includes("Thin sample"))) arr.push(hint);
        reasons.set(tm.id, arr);
      }
    }
  }
}

export function lastSeasonAvgMinutes(logs: PlayerGameLog[]): number | null {
  const prior = logs.filter((g) => g.date && g.date < NBA_SEASON_OPENING_UTC && g.minutes >= 1);
  if (!prior.length) return null;
  return prior.reduce((s, g) => s + g.minutes, 0) / prior.length;
}

function positionPriorMinutes(position: string | undefined): number {
  const p = (position ?? "").toUpperCase();
  if (p.includes("C")) return 18;
  if (p.includes("G")) return 16;
  return 17;
}

export function isNoHistoryReturnCandidate(
  player: PlayerProfile,
  injuries: InjuryEntry[]
): { active: boolean; pPlay: number; inj?: InjuryEntry } {
  const inj = findInjuryForPlayer(injuries, player);
  if (!inj) return { active: false, pPlay: 0 };
  if (
    inj.status !== "Questionable" &&
    inj.status !== "Probable" &&
    inj.status !== "Available"
  ) {
    return { active: false, pPlay: 0 };
  }
  const season = gamesThisSeason(player.gameLogs);
  const streak = consecutiveMissedStreak(player.gameLogs);
  if (season > 0 && streak < 15) return { active: false, pPlay: 0 };
  const pPlay = expectedTonightPPlay(player.id, injuries, player.name, player.teamId);
  if (pPlay < 0.01) return { active: false, pPlay: 0 };
  return { active: true, pPlay, inj };
}

function positionGroup(pos: string): string {
  const p = pos.toUpperCase();
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  if (p.includes("G")) return "guard";
  return "wing";
}

function allocateNoHistoryReturnMinutes(
  team: TeamContext,
  returner: PlayerProfile,
  pPlay: number,
  rates: Map<string, PerMinuteRates>,
  adjusted: Map<string, ProjectedStats>,
  reasons: Map<string, string[]>,
  returnContext: Map<string, PlayerReturnContext>
): void {
  const logs = team.gameLogsByPlayer.get(returner.id) ?? returner.gameLogs;
  const prior = lastSeasonAvgMinutes(logs) ?? positionPriorMinutes(returner.position);
  const rampMins = Math.min(20, prior) * pPlay;
  if (rampMins < 2) return;

  const last = playerLastName(returner.name) || "Player";
  const group = positionGroup(returner.position);
  const teammates = team.players.filter(
    (tm) =>
      tm.id !== returner.id &&
      positionGroup(tm.position) === group &&
      (adjusted.get(tm.id)?.minutes ?? 0) >= 8
  );
  if (!teammates.length) return;

  const beneficiaryLogs = teammates.map((tm) => ({
    playerId: tm.id,
    logs: team.gameLogsByPlayer.get(tm.id) ?? tm.gameLogs,
  }));
  const weights = absorptionWeightsForReturner(
    returner.id,
    beneficiaryLogs,
    team.gameLogsByPlayer
  );
  const hasWeights = [...weights.values()].some((w) => w > 0);
  const totalMins = teammates.reduce(
    (s, tm) => s + (adjusted.get(tm.id)?.minutes ?? 0),
    0
  );
  if (totalMins < 1) return;

  let remaining = rampMins;
  for (const tm of teammates) {
    const cur = adjusted.get(tm.id);
    const r = rates.get(tm.id);
    if (!cur || !r) continue;
    const beforeMin = cur.minutes;
    const histW = weights.get(tm.id) ?? 0;
    const share = hasWeights
      ? histW * rampMins
      : (beforeMin / totalMins) * rampMins;
    const take = Math.min(share, cur.minutes * 0.25, remaining);
    if (take < 0.3) continue;
    remaining -= take;
    cur.minutes = Math.max(8, cur.minutes - take);
    const ratio = cur.minutes / Math.max(1, beforeMin);
    cur.pts *= ratio;
    cur.reb *= ratio;
    cur.ast *= ratio;
    cur.threes *= ratio;
    adjusted.set(tm.id, cur);

    const dropPct = beforeMin > 0 ? (beforeMin - cur.minutes) / beforeMin : 0;
    const bag = returnContext.get(tm.id) ?? {
      effects: [],
      towardWithBlend: 0,
      returningPlayedGameIds: [],
    };
    bag.minutesDropPct = Math.max(bag.minutesDropPct ?? 0, dropPct);
    returnContext.set(tm.id, bag);

    if (dropPct >= 0.15 - 1e-9) {
      pushNoHistoryRoleRisk(reasons, tm.id, last);
    }
  }
}

/** No-season or 15+ DNPs: allocate return minutes from same-position teammates. */
export function applyReturningNoHistory(
  team: TeamContext,
  base: Map<string, ProjectedStats>,
  rates: Map<string, PerMinuteRates>,
  adjusted: Map<string, ProjectedStats>,
  reasons: Map<string, string[]>,
  returnContext: Map<string, PlayerReturnContext>
): void {
  const handledInjuryKeys = new Set<string>();

  for (const p of team.players) {
    const { active, pPlay, inj } = isNoHistoryReturnCandidate(p, team.injuries);
    if (!active) continue;
    if (inj) {
      handledInjuryKeys.add(
        `${inj.teamId}|${inj.playerName.toLowerCase()}`
      );
    }
    allocateNoHistoryReturnMinutes(
      team,
      p,
      pPlay,
      rates,
      adjusted,
      reasons,
      returnContext
    );
  }

  for (const inj of team.injuries) {
    const key = `${inj.teamId}|${inj.playerName.toLowerCase()}`;
    if (handledInjuryKeys.has(key)) continue;
    if (isOutOrDoubtful(inj.status)) continue;
    if (
      inj.status !== "Questionable" &&
      inj.status !== "Probable" &&
      inj.status !== "Available"
    ) {
      continue;
    }
    if (team.players.some((p) => findInjuryForPlayer([inj], p))) continue;
    const logs =
      inj.playerId != null && inj.playerId !== ""
        ? team.gameLogsByPlayer.get(inj.playerId) ?? []
        : [];
    if (gamesThisSeason(logs) > 0) continue;
    const pPlay = expectedTonightPPlay(
      inj.playerId ?? "",
      team.injuries,
      inj.playerName,
      inj.teamId
    );
    if (pPlay < 0.01) continue;
    const pseudo: PlayerProfile = {
      id: inj.playerId || key,
      name: inj.playerName,
      teamId: inj.teamId,
      teamName: inj.teamName,
      position: "C",
      headshotUrl: "",
      seasonAvgMinutes: 0,
      gameLogs: logs,
    };
    allocateNoHistoryReturnMinutes(
      team,
      pseudo,
      pPlay,
      rates,
      adjusted,
      reasons,
      returnContext
    );
  }
}

/** Logs weighted toward games with expected returners on floor (for hit rate / avg reasons). */
export function reweightedLogsForPlayer(
  logs: PlayerGameLog[],
  returningPlayedGameIds: Set<string>[],
  towardWithBlend: number
): PlayerGameLog[] {
  if (!returningPlayedGameIds.length || towardWithBlend < 0.05) return logs;
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const out: PlayerGameLog[] = [];
  for (const g of sorted) {
    const withAny = returningPlayedGameIds.some((ids) => ids.has(g.gameId));
    let copies = 1;
    if (withAny) {
      copies = 1 + Math.round(towardWithBlend * 3);
    } else if (towardWithBlend > 0.3) {
      continue;
    } else if (towardWithBlend > 0.15) {
      copies = 1;
    }
    for (let i = 0; i < copies; i++) out.push(g);
  }
  if (!out.length) return logs.slice(0, Math.min(5, logs.length));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function statsMostlyWithoutReturner(
  logs: PlayerGameLog[],
  effect: ReturningTeammateEffect,
  returningGameIds: Set<string>
): boolean {
  const played = logs.filter((g) => g.minutes >= 1).slice(0, 10);
  if (played.length < 4) return false;
  const without = played.filter((g) => !returningGameIds.has(g.gameId)).length;
  return without / played.length >= 0.55 && effect.shareWithout >= 0.55;
}

export function legHasNegativeReturnRisk(text: string): boolean {
  return ROLE_RISK_MAY_RETURN.test(text) || NEGATIVE_BACK.test(text);
}