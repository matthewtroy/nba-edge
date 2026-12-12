import type { InjuryEntry, PickLeg, PlayerGameLog, PlayerProfile, SlateGame } from "./types.js";
import { coalescePts } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import {
  logsForAbsenceSplits,
  logsForModelRates,
  mergePlayerGameLogsPreferEspn,
  perMinuteRates,
  projectBaseline,
  projectedMinutes,
} from "./baseline.js";
import { statValueRespectingSuspect } from "./game-log-suspect.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import {
  canonicalizeAbsenceHeadline,
  formatAbsenceHeadlineParts,
} from "./absence-headline.js";
export {
  canonicalizeAbsenceHeadline,
  formatAbsenceHeadlineParts,
} from "./absence-headline.js";
import type { PickLeg as PickLegType } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import { leadNamedAngleReason } from "./named-angle-reason.js";
import {
  consecutiveMissedFromPlayerLog,
  consecutiveTeamGamesMissed,
  teamGamesForAbsent,
} from "./playbook/new-absence.js";
import { rawModelProbability } from "./model-prob-from-stats.js";
import type { PlaybookPlayId, PlaybookSituation } from "./playbook/types.js";
import {
  isRotationRelevantForAbsenceAngle,
  passesAbsenceRotationGate,
  qualifiesStarter,
  seasonUsageShare,
  type AbsenceRotationContext,
} from "./starter-eligibility.js";
import { teammateReturnProbability } from "./role-risk.js";
import { positionBucketWeights, type PositionBucket } from "./minutes-position.js";
import { ABSENCE_ANGLE_THRESHOLDS } from "./absence-angle-config.js";
import { NBA_SEASON_OPENING_UTC } from "./pricing-config.js";
import type { PlayerTrackingDay } from "./player-tracking-cache-types.js";

const T = ABSENCE_ANGLE_THRESHOLDS;
/** Beneficiary lift needs this many with-games and this many without-games. */
const LIFT_SAMPLE_MIN = 3;
/** Compare pre-absence splits once the absentee has missed this many team games. */
const LONG_ABSENCE_MISSED_GAMES = 10;
/** Co-absent sample includes outs at or above this season team usage share. */
const CO_ABSENT_MIN_USAGE_SHARE = 0.12;


const PROBE_LINES: { market: "pts" | "reb" | "ast" | "3pm"; line: number }[] = [
  { market: "reb", line: 3 },
  { market: "reb", line: 5 },
  { market: "reb", line: 8 },
  { market: "reb", line: 10 },
  { market: "pts", line: 10 },
  { market: "pts", line: 15 },
  { market: "ast", line: 3 },
  { market: "ast", line: 5 },
  { market: "3pm", line: 1 },
  { market: "3pm", line: 2 },
];

export type AbsenceProjectionPlayerMeta = {
  absenceAdjusted: boolean;
  withoutSampleGames: number;
  absentLabel: string;
  absentPlayerId?: string;
  reasonSnippet: string;
  /** False when a low-usage absence did not earn a minutes-driven angle. */
  quoteOnLegs?: boolean;
  preStats: ProjectedStats;
  engineScore?: number;
  volumeLine?: string;
};

export type VolumeLifts = {
  min: number;
  started: number;
  fga: number;
  fg3a: number;
  fta: number;
  usage: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  q1pts: number;
  q1reb: number;
  q1ast: number;
  potAst: number;
  rebChances: number;
  trackingSource: "nba" | "espn" | "none";
  withoutN: number;
  withN: number;
  confidence: number;
  consistency: number;
  recency: number;
};

export type BeneficiaryEngineRow = {
  beneficiaryId: string;
  beneficiaryName: string;
  absentIds: string[];
  absentLabels: string[];
  lifts: VolumeLifts;
  plays: PlaybookPlayId[];
  reasonLine: string;
  strength: number;
};

function usualMinutes(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  return played.reduce((s, g) => s + g.minutes, 0) / played.length;
}

type AbsentInGameStatus = "played" | "absent" | "unknown";

function absentStatusInGame(teammateLogs: PlayerGameLog[], gameId: string): AbsentInGameStatus {
  const merged = mergePlayerGameLogsPreferEspn(teammateLogs);
  const row = merged.find((g) => g.gameId === gameId);
  if (!row) return "unknown";
  if (row.minutes < 1) return "absent";
  const usual = usualMinutes(merged);
  if (usual < 1) return row.minutes < 10 ? "absent" : "played";
  return row.minutes < usual * T.minAbsentPlayShare ? "absent" : "played";
}

function teammateAbsentInGame(teammateLogs: PlayerGameLog[], gameId: string): boolean {
  return absentStatusInGame(teammateLogs, gameId) === "absent";
}

function absentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  return teammateAbsentInGame(logs, gameId);
}

export function withoutGamesForSingleAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForAbsenceSplits(beneficiaryLogs);
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  return played.filter(
    (g) => absentStatusInGame(absentLogs, g.gameId) !== "played"
  );
}

export function withGamesForSingleAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForAbsenceSplits(beneficiaryLogs);
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  return played.filter(
    (g) => absentStatusInGame(absentLogs, g.gameId) === "played"
  );
}

function coAbsentStillOut(
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  gameId: string
): boolean {
  return absentIds.every((id) => absentInGame(logsByPlayer.get(id) ?? [], gameId));
}

function withoutGamesForAbsentIds(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  if (!absentIds.length) return [];
  const played = logsForAbsenceSplits(beneficiaryLogs);
  return played.filter((g) => coAbsentStillOut(absentIds, logsByPlayer, g.gameId));
}

function withGamesForAbsentIds(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  if (!absentIds.length) return [];
  const played = logsForAbsenceSplits(beneficiaryLogs);
  return played.filter((g) => !coAbsentStillOut(absentIds, logsByPlayer, g.gameId));
}

function absentMissedGames(
  absentLogs: PlayerGameLog[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): number {
  const teamGames = teamGamesForAbsent(absentLogs, logsByPlayer, teamPlayerIds);
  if (teamGames.length) return consecutiveTeamGamesMissed(absentLogs, teamGames);
  return consecutiveMissedFromPlayerLog(absentLogs);
}

export function comparisonBaselineForAbsence(
  beneficiaryLogs: PlayerGameLog[],
  withG: PlayerGameLog[],
  absentLogs: PlayerGameLog[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): PlayerGameLog[] {
  const missed = absentMissedGames(absentLogs, logsByPlayer, teamPlayerIds);
  // Prefer with-games at ≥10 min when the sample is large enough for a % lift.
  const withMeaningful = meaningfulWithBaseline(withG);
  if (withMeaningful.length >= LIFT_SAMPLE_MIN) return withMeaningful;
  if (missed >= LONG_ABSENCE_MISSED_GAMES && withMeaningful.length > 0) return withMeaningful;
  if (withG.length >= LIFT_SAMPLE_MIN) return withG;
  if (missed >= LONG_ABSENCE_MISSED_GAMES && withG.length > 0) return withG;
  return logsForAbsenceSplits(beneficiaryLogs);
}

function highUsageCoAbsentIds(
  outs: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamId: string
): string[] {
  const scored: { id: string; share: number }[] = [];
  for (const inj of outs) {
    if (inj.teamId !== teamId) continue;
    const logs = logsByPlayer.get(inj.playerId) ?? [];
    const ctx = {
      teamId,
      teammateLogs: teammateLogsFor(inj.playerId, teamId, logsByPlayer),
    };
    if (!passesAbsenceRotationGate(logs, ctx)) continue;
    const share = seasonUsageShare(logs, ctx);
    if (share + 1e-9 >= CO_ABSENT_MIN_USAGE_SHARE || absentPlayerHighUsage(logs, ctx)) {
      scored.push({ id: inj.playerId, share });
    }
  }
  scored.sort((a, b) => b.share - a.share);
  if (scored.length < 2) return [];
  return scored.slice(0, Math.min(4, scored.length)).map((row) => row.id);
}

/** Rotation outs for combined any-out samples (usual ≥15 or rotation gate). */
function rotationCoAbsentIds(
  outs: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamId: string
): string[] {
  const scored: { id: string; usual: number }[] = [];
  for (const inj of outs) {
    if (inj.teamId !== teamId) continue;
    const logs = logsByPlayer.get(inj.playerId) ?? [];
    const usual = usualMinutes(logs);
    const ctx = {
      teamId,
      teammateLogs: teammateLogsFor(inj.playerId, teamId, logsByPlayer),
    };
    if (!(passesAbsenceRotationGate(logs, ctx) || usual + 1e-9 >= T.minAbsentUsualMinutes)) {
      continue;
    }
    scored.push({ id: inj.playerId, usual });
  }
  scored.sort((a, b) => b.usual - a.usual);
  if (scored.length < 2) return [];
  return scored.slice(0, Math.min(4, scored.length)).map((row) => row.id);
}

/** Games where any listed absentee was out. */
function withoutGamesAnyAbsentIds(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  if (!absentIds.length) return [];
  const played = logsForAbsenceSplits(beneficiaryLogs);
  return played.filter((g) =>
    absentIds.some((id) => absentStatusInGame(logsByPlayer.get(id) ?? [], g.gameId) !== "played")
  );
}

/** Games where every listed absentee played. */
function withGamesAllPresentIds(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  if (!absentIds.length) return [];
  const played = logsForAbsenceSplits(beneficiaryLogs);
  return played.filter((g) =>
    absentIds.every((id) => absentStatusInGame(logsByPlayer.get(id) ?? [], g.gameId) === "played")
  );
}

/** Drop sub-10-minute with rows from a baseline (DNPs / garbage). */
function meaningfulWithBaseline(games: PlayerGameLog[]): PlayerGameLog[] {
  return games.filter((g) => g.minutes + 1e-9 >= 10);
}

function combinedAbsentDisplayName(
  ids: string[],
  outs: InjuryEntry[]
): string {
  const names = ids
    .map((id) => outs.find((o) => o.playerId === id)?.playerName)
    .filter((n): n is string => Boolean(n))
    .map((n) => playerLastName(n));
  return names.join("/");
}

function recentWeightedAvg(
  games: PlayerGameLog[],
  pick: (g: PlayerGameLog) => number
): number {
  if (!games.length) return 0;
  let wSum = 0;
  let vSum = 0;
  const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
  for (let i = 0; i < sorted.length; i++) {
    const w = 1 / (1 + i * 0.12);
    wSum += w;
    vSum += w * pick(sorted[i]!);
  }
  return vSum / Math.max(1e-6, wSum);
}

function perMinutePick(games: PlayerGameLog[], pick: (g: PlayerGameLog) => number): number {
  const mins = games.reduce((s, g) => s + Math.max(g.minutes, 0.5), 0);
  if (mins < 1) return 0;
  return games.reduce((s, g) => s + pick(g), 0) / mins;
}

function perMinuteMarketPick(
  games: PlayerGameLog[],
  market: "pts" | "reb" | "ast" | "3pm"
): number {
  let mins = 0;
  let statSum = 0;
  for (const g of games) {
    const v = statValueRespectingSuspect(g, market);
    if (v == null || !Number.isFinite(v)) continue;
    const m = Math.max(g.minutes, 0.5);
    mins += m;
    statSum += v;
  }
  if (mins < 1) return 0;
  return statSum / mins;
}

function usagePerMin(g: PlayerGameLog): number {
  const fga = g.fga ?? 0;
  const fta = g.fta ?? 0;
  return (fga + 0.44 * fta) / Math.max(g.minutes, 0.5);
}

function startedRate(games: PlayerGameLog[]): number {
  if (!games.length) return 0;
  let n = 0;
  for (const g of games) {
    if (g.started === true || (g.started !== false && g.minutes >= 20)) n += 1;
  }
  return n / games.length;
}

function q1Avg(games: PlayerGameLog[], key: "q1Pts" | "q1Reb" | "q1Ast"): number {
  const withQ = games.filter((g) => g[key] != null);
  if (!withQ.length) return 0;
  return withQ.reduce((s, g) => s + (g[key] ?? 0), 0) / withQ.length;
}

function liftDelta(without: PlayerGameLog[], withG: PlayerGameLog[]): number {
  const a = recentWeightedAvg(without, (g) => g.minutes);
  const b = recentWeightedAvg(withG, (g) => g.minutes);
  return a - b;
}

function logStatPerMin(g: PlayerGameLog, key: "reb" | "ast" | "pts"): number | null {
  const v = statValueRespectingSuspect(g, key);
  if (v == null || !Number.isFinite(v)) return null;
  return v / Math.max(g.minutes, 0.5);
}

function consistencyScore(without: PlayerGameLog[], withG: PlayerGameLog[], key: "reb" | "ast" | "pts"): number {
  if (without.length < 2) return 0.3;
  const vals = without.map((g) => logStatPerMin(g, key)).filter((v): v is number => v != null);
  if (vals.length < 2) return 0.3;
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const var_ = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  const withRates = withG.map((g) => logStatPerMin(g, key)).filter((v): v is number => v != null);
  const withMean =
    withRates.length > 0
      ? withRates.reduce((s, v) => s + v, 0) / withRates.length
      : mean;
  const signal = mean - withMean;
  return signal > 0 ? Math.max(0, 1 - Math.sqrt(var_) / (Math.abs(mean) + 0.05)) : 0;
}

function confidenceFromSample(n: number): number {
  if (n < T.confidenceLowGames) return 0.35;
  if (n >= T.confidenceHighGames) return 1;
  return 0.35 + ((n - T.confidenceLowGames) / (T.confidenceHighGames - T.confidenceLowGames)) * 0.65;
}

export function computeVolumeLifts(input: {
  beneficiaryLogs: PlayerGameLog[];
  absentId: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  rootDir?: string;
  slateDate?: string;
  playerId: string;
  trackingRow?: PlayerTrackingDay | null;
  /** When set, all absentIds must be out for each without-game (multi-absence). */
  coAbsentIds?: string[];
  compareWith?: PlayerGameLog[];
  /** Allow compare-with shorter than LIFT_SAMPLE_MIN (long-term or multi-out). */
  allowThinWithCompare?: boolean;
}): VolumeLifts | null {
  const absentIds =
    input.coAbsentIds?.length && input.coAbsentIds.includes(input.absentId)
      ? input.coAbsentIds
      : [input.absentId];
  const without =
    absentIds.length > 1
      ? withoutGamesForAbsentIds(input.beneficiaryLogs, absentIds, input.logsByPlayer)
      : withoutGamesForSingleAbsent(input.beneficiaryLogs, input.absentId, input.logsByPlayer);
  const withG =
    absentIds.length > 1
      ? withGamesForAbsentIds(input.beneficiaryLogs, absentIds, input.logsByPlayer)
      : withGamesForSingleAbsent(input.beneficiaryLogs, input.absentId, input.logsByPlayer);
  const compareWith = input.compareWith ?? withG;
  if (without.length < LIFT_SAMPLE_MIN) return null;
  if (compareWith.length < 1) return null;
  if (compareWith.length < LIFT_SAMPLE_MIN && !input.allowThinWithCompare) return null;
  if (recentWeightedAvg(without, (g) => g.minutes) < T.minBeneficiaryMinutesWithout) return null;

  const tr = input.trackingRow ?? null;
  const trackingSource: VolumeLifts["trackingSource"] =
    tr?.source === "nba" ? "nba" : tr?.source === "espn" ? "espn" : "none";

  const potAst = tr?.potentialAst ?? 0;
  const rebChances = tr?.potentialReb ?? 0;
  return {
    min: liftDelta(without, compareWith),
    started: startedRate(without) - startedRate(compareWith),
    fga: perMinutePick(without, (g) => g.fga ?? 0) - perMinutePick(compareWith, (g) => g.fga ?? 0),
    fg3a: perMinutePick(without, (g) => g.fg3a ?? 0) - perMinutePick(compareWith, (g) => g.fg3a ?? 0),
    fta: perMinutePick(without, (g) => g.fta ?? 0) - perMinutePick(compareWith, (g) => g.fta ?? 0),
    usage: perMinutePick(without, usagePerMin) - perMinutePick(compareWith, usagePerMin),
    pts: perMinuteMarketPick(without, "pts") - perMinuteMarketPick(compareWith, "pts"),
    reb: perMinuteMarketPick(without, "reb") - perMinuteMarketPick(compareWith, "reb"),
    ast: perMinuteMarketPick(without, "ast") - perMinuteMarketPick(compareWith, "ast"),
    threes: perMinuteMarketPick(without, "3pm") - perMinuteMarketPick(compareWith, "3pm"),
    q1pts: q1Avg(without, "q1Pts") - q1Avg(compareWith, "q1Pts"),
    q1reb: q1Avg(without, "q1Reb") - q1Avg(compareWith, "q1Reb"),
    q1ast: q1Avg(without, "q1Ast") - q1Avg(compareWith, "q1Ast"),
    potAst: trackingSource === "nba" && potAst > 0 ? potAst * 0.02 : 0,
    rebChances: trackingSource === "nba" && rebChances > 0 ? rebChances * 0.02 : 0,
    trackingSource,
    withoutN: without.length,
    withN: compareWith.length,
    confidence: confidenceFromSample(Math.min(without.length, compareWith.length)),
    consistency:
      (consistencyScore(without, compareWith, "reb") + consistencyScore(without, compareWith, "ast")) / 2,
    recency: Math.min(1, without.length / 6),
  };
}

/** Shrink a lift toward zero. Weight is n/(n+5). */
export function liftShrinkWeight(n: number): number {
  if (n <= 0) return 0;
  return n / (n + 5);
}

/** Headline rank: season usage share × shrunk lift × confidence. */
export function absenceRankScore(usageShare: number, shrunkLift: number, confidence: number): number {
  return Math.max(0, usageShare) * Math.max(0, shrunkLift) * Math.max(0, confidence);
}

export function meanStat(
  games: PlayerGameLog[],
  stat: "minutes" | "pts" | "reb" | "ast" | "threes"
): number {
  if (!games.length) return 0;
  if (stat === "minutes") {
    return games.reduce((s, g) => s + g.minutes, 0) / games.length;
  }
  const market = stat === "threes" ? "3pm" : stat;
  let sum = 0;
  let n = 0;
  for (const g of games) {
    const v = statValueRespectingSuspect(g, market);
    if (v == null || !Number.isFinite(v)) continue;
    sum += v;
    n += 1;
  }
  return n > 0 ? sum / n : 0;
}

export type HeadlineStat = "pts" | "reb" | "ast" | "3pm";

/** Pipeline generator — single source for absence headlines. */
export function formatHeadlineAbsence(input: {
  absentName: string;
  beneficiaryName: string;
  without: PlayerGameLog[];
  baseline: PlayerGameLog[];
  stat?: HeadlineStat;
}): string {
  const absent = playerLastName(input.absentName);
  const ben = playerLastName(input.beneficiaryName);
  const stats = ["ast", "pts", "reb"] as const;
  let best: HeadlineStat = "ast";
  if (input.stat) {
    best = input.stat;
  } else {
    let bestLift = -Infinity;
    for (const stat of stats) {
      const lift = meanStat(input.without, stat) - meanStat(input.baseline, stat);
      if (lift > bestLift) {
        bestLift = lift;
        best = stat;
      }
    }
    if (!(bestLift > 0)) {
      best = stats.reduce((a, b) => (meanStat(input.without, a) >= meanStat(input.without, b) ? a : b));
    }
  }
  const field = best === "3pm" ? "threes" : best;
  const label = best === "3pm" ? "3pm" : best;
  return formatAbsenceHeadlineParts({
    absentLast: absent,
    beneficiaryLast: ben,
    avg: meanStat(input.without, field),
    label,
    mins: meanStat(input.without, "minutes"),
    season: meanStat(input.baseline, field),
    games: input.without.length,
    pluralAbsent: absent.includes("/"),
  });
}

function meanUsage(games: PlayerGameLog[]): number {
  if (!games.length) return 0;
  return games.reduce((s, g) => s + (g.fga ?? 0) + 0.44 * (g.fta ?? 0), 0) / games.length;
}

function meanAttempts(games: PlayerGameLog[], key: "fg3a"): number {
  if (!games.length) return 0;
  return games.reduce((s, g) => s + (g[key] ?? 0), 0) / games.length;
}

/** A quoted with/without pair that rounds to the same tenth is not a lift. */
function numbersLift(withoutAvg: number, baseAvg: number): boolean {
  return withoutAvg > baseAvg && withoutAvg.toFixed(1) !== baseAvg.toFixed(1);
}

/** Headline quoted sample must clear Main Play lift gate (no import from main-play-angle-lift — breaks cycle). */
function absenceHeadlinePassesMainPlayLiftGate(headline: string): boolean {
  if (absenceHeadlineIsFlat(headline)) return false;
  const t = canonicalizeAbsenceHeadline(headline.trim());
  const m = t.match(
    /(\d+\.\d+)\s+(pts|reb|ast|3pm)\s+in\s+(\d+)\s+games?\s+without (?:him|them)\s+\(vs\s+(\d+\.\d+)\s+avg\)/i
  );
  if (!m) return true;
  const without = Number(m[1]);
  const stat = m[2]!.toLowerCase();
  const games = Number(m[3]);
  const season = Number(m[4]);
  if (!(season > 0) || !(games > 0) || !(without > season)) return false;
  const raw = without - season;
  const shrunk = raw * (games / (games + 5));
  const absMin =
    stat === "pts" ? 2 : stat === "reb" ? 1.5 : stat === "ast" ? 1.5 : 0.7;
  if (shrunk + 1e-12 < absMin) return false;
  if (shrunk / season + 1e-12 < 0.2) return false;
  return true;
}

export function absenceHeadlineIsFlat(snippet: string): boolean {
  const canonical = canonicalizeAbsenceHeadline(snippet);
  const arrow = canonical.match(
    /(\d+\.\d+) (?:pts|reb|ast|3pm) in .+ without (?:him|them) \(vs (\d+\.\d+) avg\)/
  );
  if (arrow && arrow[1] === arrow[2]) return true;
  const withAvg = snippet.match(
    /averages (\d+\.\d+) (?:pts|reb|ast|3pm)[\s\S]*\(season (\d+\.\d+)\)/
  );
  if (withAvg && withAvg[1] === withAvg[2]) return true;
  const legacy = snippet.match(
    /(\d+\.\d+) (?:pts|reb|ast|3pm),[\s\S]*\(season (\d+\.\d+)\)/
  );
  return !!legacy && legacy[1] === legacy[2];
}

function teammateLogsFor(
  playerId: string,
  teamId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[][] {
  const mates: PlayerGameLog[][] = [];
  for (const [id, logs] of logsByPlayer) {
    if (id === playerId) continue;
    const onTeam = logs.filter((g) => !g.teamId || g.teamId === teamId);
    if (onTeam.some((g) => g.minutes >= 1)) mates.push(onTeam);
  }
  return mates;
}

function absentQualifiesFlatLongTermOut(
  absentLogs: PlayerGameLog[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  rosterIds: string[],
  slateDate?: string
): boolean {
  const missed = absentMissedGames(absentLogs, logsByPlayer, rosterIds);
  if (missed >= LONG_ABSENCE_MISSED_GAMES) return true;
  const played = logsForModelRates(absentLogs);
  const last = played
    .map((g) => g.date.slice(0, 10))
    .filter(Boolean)
    .sort()
    .pop();
  if (!last || !slateDate) return false;
  const gapDays =
    (Date.parse(slateDate.slice(0, 10)) - Date.parse(last)) / (24 * 60 * 60 * 1000);
  return gapDays >= 14 && missed >= 6;
}

function teammateLogsForRoster(
  playerId: string,
  teamId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  rosterIds: string[]
): PlayerGameLog[][] {
  const mates: PlayerGameLog[][] = [];
  for (const id of rosterIds) {
    if (id === playerId) continue;
    const logs = logsByPlayer.get(id) ?? [];
    const onTeam = logs.filter((g) => !g.teamId || g.teamId === teamId);
    if (onTeam.some((g) => g.minutes >= 1)) mates.push(onTeam);
  }
  return mates;
}

export type RankedAbsence = {
  injury: InjuryEntry;
  score: number;
  usageShare: number;
  shrunkLift: number;
  confidence: number;
  lifts: VolumeLifts | null;
  without: PlayerGameLog[];
  withGames: PlayerGameLog[];
  headline: string;
  /** When set, headline uses combined absentee last names. */
  coAbsentIds?: string[];
  roleChange?: boolean;
};

/**
 * One absence per beneficiary. Score is usage share × shrunk per-game lift × confidence.
 * A season-long absence with no with-games still gets a name, ranked under any real lift.
 */
export function rankAbsencesForBeneficiary(input: {
  beneficiaryName: string;
  beneficiaryLogs: PlayerGameLog[];
  teamId: string;
  outs: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  playerId: string;
  trackingRow?: PlayerTrackingDay | null;
  rootDir?: string;
  slateDate?: string;
  teamPlayerIds?: string[];
}): RankedAbsence | null {
  const teamPlayerIds = input.teamPlayerIds ?? [];
  const coAbsentIds = highUsageCoAbsentIds(input.outs, input.logsByPlayer, input.teamId);
  const rotationAbsentIds = rotationCoAbsentIds(input.outs, input.logsByPlayer, input.teamId);

  type Candidate = {
    injury: InjuryEntry;
    usageShare: number;
    without: PlayerGameLog[];
    withGames: PlayerGameLog[];
    baseline: PlayerGameLog[];
    coAbsentIds?: string[];
    roleChange?: boolean;
  };
  const candidates: Candidate[] = [];

  for (const inj of input.outs) {
    if (inj.playerId === input.playerId) continue;
    const absentLogs = input.logsByPlayer.get(inj.playerId) ?? [];
    const ctx = {
      teamId: input.teamId,
      teammateLogs: teammateLogsFor(inj.playerId, input.teamId, input.logsByPlayer),
    };
    if (!passesAbsenceRotationGate(absentLogs, ctx)) continue;
    const without = withoutGamesForSingleAbsent(
      input.beneficiaryLogs,
      inj.playerId,
      input.logsByPlayer
    );
    const withG = withGamesForSingleAbsent(input.beneficiaryLogs, inj.playerId, input.logsByPlayer);
    if (without.length < LIFT_SAMPLE_MIN) continue;
    if (meanStat(without, "minutes") < T.minBeneficiaryMinutesWithout) continue;
    const baseline = comparisonBaselineForAbsence(
      input.beneficiaryLogs,
      withG,
      absentLogs,
      input.logsByPlayer,
      teamPlayerIds
    );
    candidates.push({
      injury: inj,
      usageShare: seasonUsageShare(absentLogs, ctx),
      without,
      withGames: withG,
      baseline,
    });
  }

  const maxSingleWithout = candidates.length
    ? Math.max(...candidates.map((row) => row.without.length))
    : 0;
  const thinSingles = maxSingleWithout < LIFT_SAMPLE_MIN;

  const pushCombinedCandidate = (
    ids: string[],
    withoutFn: typeof withoutGamesForAbsentIds,
    withFn: typeof withGamesForAbsentIds,
    anyOut: boolean
  ) => {
    if (ids.length < 2) return;
    const without = anyOut
      ? withoutGamesAnyAbsentIds(input.beneficiaryLogs, ids, input.logsByPlayer)
      : withoutFn(input.beneficiaryLogs, ids, input.logsByPlayer);
    const richerCoSample =
      without.length >= LIFT_SAMPLE_MIN && without.length > maxSingleWithout;
    if (
      !(richerCoSample || thinSingles) ||
      meanStat(without, "minutes") < T.minBeneficiaryMinutesWithout
    ) {
      return;
    }
    const withG = anyOut
      ? withGamesAllPresentIds(input.beneficiaryLogs, ids, input.logsByPlayer)
      : withFn(input.beneficiaryLogs, ids, input.logsByPlayer);
    let primary = input.outs.find((row) => row.playerId === ids[0]);
    let topShare = -1;
    for (const id of ids) {
      const inj = input.outs.find((row) => row.playerId === id);
      if (!inj) continue;
      const logs = input.logsByPlayer.get(id) ?? [];
      const ctx = {
        teamId: input.teamId,
        teammateLogs: teammateLogsFor(id, input.teamId, input.logsByPlayer),
      };
      const share = seasonUsageShare(logs, ctx);
      if (share > topShare) {
        topShare = share;
        primary = inj;
      }
    }
    if (!primary || primary.playerId === input.playerId) return;
    const absentLogs = input.logsByPlayer.get(primary.playerId) ?? [];
    const baseline = comparisonBaselineForAbsence(
      input.beneficiaryLogs,
      withG,
      absentLogs,
      input.logsByPlayer,
      teamPlayerIds
    );
    candidates.push({
      injury: primary,
      usageShare: topShare,
      without,
      withGames: withG,
      baseline,
      coAbsentIds: ids,
      // Shared SoT labels role-change when meaningful with (<10 min excluded) is thin.
      roleChange: meaningfulWithBaseline(withG).length < LIFT_SAMPLE_MIN && withG.length > 0,
    });
  };

  pushCombinedCandidate(coAbsentIds, withoutGamesForAbsentIds, withGamesForAbsentIds, false);
  // Rotation multi-out any-absent sample only when no single absentee cleared the sample floor.
  if (thinSingles && rotationAbsentIds.length >= 2) {
    pushCombinedCandidate(
      rotationAbsentIds,
      withoutGamesForAbsentIds,
      withGamesForAbsentIds,
      true
    );
  }

  let best: RankedAbsence | null = null;
  for (const cand of candidates) {
    const baseline = cand.baseline;
    const { injury: inj, without, withGames: withG, usageShare, coAbsentIds: coIds } = cand;
    const absentDisplay =
      coIds && coIds.length >= 2
        ? combinedAbsentDisplayName(coIds, input.outs)
        : inj.playerName;
    const headline = cand.roleChange
      ? `${
          coIds && coIds.length >= 2
            ? combinedAbsentDisplayName(coIds, input.outs)
            : playerLastName(inj.playerName)
        } out → ${playerLastName(input.beneficiaryName)} role change`
      : formatHeadlineAbsence({
          absentName: absentDisplay.includes("/")
            ? absentDisplay
            : inj.playerName,
          beneficiaryName: input.beneficiaryName,
          without,
          baseline: baseline.length ? baseline : withG,
        });
    // Combined multi-name already uses last names joined by "/"; plural pronoun.
    const headlineFinal =
      coIds && coIds.length >= 2 && !cand.roleChange
        ? headline.replace(/without him/i, "without them")
        : headline;
    let lifts: VolumeLifts | null = null;
    let shrunkLift = 0;
    let confidence = 0;
    const compareWith = baseline.length > 0 ? baseline : withG;
    const missed = absentMissedGames(
      input.logsByPlayer.get(inj.playerId) ?? [],
      input.logsByPlayer,
      teamPlayerIds
    );
    const liftsComparable =
      withG.length >= LIFT_SAMPLE_MIN ||
      (missed >= LONG_ABSENCE_MISSED_GAMES && withG.length > 0) ||
      (coIds?.length ?? 0) >= 2;
    if (liftsComparable && compareWith.length > 0) {
      lifts = computeVolumeLifts({
        beneficiaryLogs: input.beneficiaryLogs,
        absentId: inj.playerId,
        logsByPlayer: input.logsByPlayer,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
        playerId: input.playerId,
        trackingRow: input.trackingRow,
        coAbsentIds: coIds,
        compareWith,
        allowThinWithCompare: missed >= LONG_ABSENCE_MISSED_GAMES || (coIds?.length ?? 0) >= 2,
      });
    }
    if (lifts) {
      const n = Math.min(without.length, compareWith.length);
      const weight = liftShrinkWeight(n);
      const perGame = Math.max(
        0,
        meanStat(without, "minutes") - meanStat(compareWith, "minutes"),
        meanStat(without, "pts") - meanStat(compareWith, "pts"),
        meanStat(without, "reb") - meanStat(compareWith, "reb"),
        meanStat(without, "ast") - meanStat(compareWith, "ast")
      );
      shrunkLift = perGame * weight;
      confidence = weight;
    } else {
      if (withG.length >= LIFT_SAMPLE_MIN) {
        if (
          !numbersLift(meanStat(without, "pts"), meanStat(baseline, "pts")) &&
          !numbersLift(meanStat(without, "reb"), meanStat(baseline, "reb")) &&
          !numbersLift(meanStat(without, "ast"), meanStat(baseline, "ast")) &&
          !numbersLift(meanUsage(without), meanUsage(baseline))
        ) {
          continue;
        }
      }
      shrunkLift = 0.01;
      confidence = liftShrinkWeight(Math.min(without.length, Math.max(compareWith.length, 1)));
    }
    const score = absenceRankScore(usageShare, shrunkLift, confidence);
    if (!best || score > best.score) {
      best = {
        injury: inj,
        score,
        usageShare,
        shrunkLift,
        confidence,
        lifts,
        without,
        withGames: withG,
        headline: headlineFinal,
        coAbsentIds: coIds,
        roleChange: cand.roleChange,
      };
    }
  }
  return best && best.score > 0 ? best : null;
}

function outcomeStrong(market: PickLeg["market"], lifts: VolumeLifts): boolean {
  if (market === "reb" || market === "q1reb") {
    return (
      lifts.reb >= T.minRebLift &&
      (lifts.min >= T.minMinutesLift * 0.5 ||
        (lifts.trackingSource === "nba" ? lifts.rebChances >= T.minRebLift : lifts.min >= 1))
    );
  }
  if (market === "ast" || market === "q1ast") {
    return (
      lifts.ast >= T.minAstLift &&
      (lifts.usage >= T.minPtsUsageLift * 0.5 ||
        (lifts.trackingSource === "nba" ? lifts.potAst >= T.minAstLift : true))
    );
  }
  if (market === "3pm") {
    return lifts.threes >= T.minThreesLift && lifts.fg3a >= T.min3paLift;
  }
  if (market === "pts" || market === "q1pts") {
    return lifts.pts >= 0.08 && (lifts.fga >= T.minFgaLift || lifts.usage >= T.minPtsUsageLift);
  }
  return false;
}

export function playsForLifts(
  lifts: VolumeLifts,
  opts?: { absentRebPerMin?: number; absentMins?: number }
): PlaybookPlayId[] {
  const out: PlaybookPlayId[] = [];
  const promoted = lifts.started >= 0.45 - 1e-9 || lifts.min >= T.r1PromotedMin - 2;
  const withoutMinLift = lifts.min >= T.minMinutesLift * 0.6;
  if (promoted && withoutMinLift) out.push("R1");
  const absentRebBig =
    (opts?.absentRebPerMin ?? 0) >= 0.11 && (opts?.absentMins ?? 0) >= T.minAbsentUsualMinutes;
  if (
    lifts.reb >= T.minRebLift &&
    (lifts.min >= T.minMinutesLift * 0.8 || lifts.rebChances >= T.minRebLift)
  ) {
    out.push("R2");
  } else if (absentRebBig && lifts.min >= 3 && withoutMinLift) {
    out.push("R2");
  }
  if (lifts.fga >= T.minFgaLift || lifts.usage >= T.minPtsUsageLift) out.push("R3");
  if (
    lifts.ast >= T.minAstLift &&
    (lifts.usage >= T.minPtsUsageLift * 0.4 || lifts.potAst >= T.minAstLift * 0.5)
  ) {
    out.push("R4");
  }
  return [...new Set(out)];
}

/** Season usage from every played game, including boxscore backfill. */
function playedUsageVolume(logs: PlayerGameLog[], teamId?: string): number {
  let volume = 0;
  for (const game of logs) {
    if ((game.minutes ?? 0) < 1) continue;
    const day = (game.date ?? "").slice(0, 10);
    if (day && day < NBA_SEASON_OPENING_UTC) continue;
    if (teamId && game.teamId !== teamId) continue;
    const attempts = (game.fga ?? 0) + 0.44 * (game.fta ?? 0);
    volume += attempts > 0 ? attempts : (coalescePts(game.pts) ?? 0) * 0.45;
  }
  return volume;
}

/** Top 4 on the team, or at least 15% of team usage. */
export function absentPlayerHighUsage(
  logs: PlayerGameLog[],
  ctx?: AbsenceRotationContext
): boolean {
  const onThisTeam = !ctx?.teamId || playedUsageVolume(logs, ctx.teamId) > 0;
  if (!onThisTeam) return true;
  const self = playedUsageVolume(logs, ctx?.teamId);
  let team = self;
  let ahead = 0;
  for (const mate of ctx?.teammateLogs ?? []) {
    const volume = playedUsageVolume(mate, ctx?.teamId);
    team += volume;
    if (volume > self + 1e-9) ahead += 1;
  }
  const share = team > 0 ? self / team : 0;
  return ahead < 4 || share + 1e-9 >= 0.15;
}

/**
 * A low-usage absentee only moves a teammate when minutes rise 4+, the
 * per-minute rate holds, and the shrunk lift is +3 pts or +1 reb/ast.
 */
export function lowUsageMinutesAngle(
  market: HeadlineStat,
  without: PlayerGameLog[],
  baseline: PlayerGameLog[]
): boolean {
  if (meanStat(without, "minutes") - meanStat(baseline, "minutes") + 1e-9 < 4) return false;
  const field = market === "3pm" ? "threes" : market;
  const rate = (rows: PlayerGameLog[]) => {
    const mins = rows.reduce((sum, game) => sum + game.minutes, 0);
    if (mins <= 0) return 0;
    return (
      rows.reduce(
        (sum, game) =>
          sum +
          (field === "threes"
            ? game.threes ?? 0
            : field === "pts"
              ? (statValueRespectingSuspect(game, "pts") ?? 0)
              : field === "reb" || field === "ast"
                ? (statValueRespectingSuspect(game, field) ?? 0)
                : game[field]),
        0
      ) / mins
    );
  };
  if (rate(without) + 1e-9 < rate(baseline)) return false;
  const n = Math.min(without.length, baseline.length);
  if (n <= 0) return false;
  const shrunk = (meanStat(without, field) - meanStat(baseline, field)) * (n / (n + 5));
  if (market === "pts") return shrunk + 1e-9 >= 3;
  return shrunk + 1e-9 >= 1;
}

export type StatMatchedAngle = {
  play: PlaybookPlayId;
  market: HeadlineStat;
  headline: string;
};

/**
 * A tag is only for the stat that lifted. Pts uses pts or usage/FGA, reb uses
 * reb or minutes plus a missing big, ast uses ast or usage, 3pm uses 3PA.
 */
export function statMatchedAngles(input: {
  lifts: VolumeLifts | null;
  headline: string;
  without: PlayerGameLog[];
  baseline: PlayerGameLog[];
  absentName: string;
  beneficiaryName: string;
  absentRebPerMin?: number;
  absentMins?: number;
  /** Games with the absent player. A short with-sample is not an angle. */
  withSample?: number;
  /** Usual minutes for the absentee on this team (gates flat long-term outs). */
  absentUsualMinutes?: number;
  /** PIT has no with-sample for a rotation-level long-term out. */
  allowFlatLongTermOut?: boolean;
}): StatMatchedAngle[] {
  const headlineFor = (stat: HeadlineStat) =>
    formatHeadlineAbsence({
      absentName: input.absentName,
      beneficiaryName: input.beneficiaryName,
      without: input.without,
      baseline: input.baseline,
      stat,
    });
  const usageLine = () => {
    const absent = playerLastName(input.absentName);
    const ben = playerLastName(input.beneficiaryName);
    const mins = meanStat(input.without, "minutes");
    const uw = meanUsage(input.without);
    const ub = meanUsage(input.baseline);
    return `${absent} out: ${ben} usage ${uw.toFixed(1)} (season ${ub.toFixed(1)}), ${mins.toFixed(0)} min in ${input.without.length} games without him`;
  };
  const threePointAttemptLine = () => {
    const absent = playerLastName(input.absentName);
    const ben = playerLastName(input.beneficiaryName);
    const mins = meanStat(input.without, "minutes");
    const aw = meanAttempts(input.without, "fg3a");
    const ab = meanAttempts(input.baseline, "fg3a");
    return `${absent} out: ${ben} 3PA ${aw.toFixed(1)} (season ${ab.toFixed(1)}), ${mins.toFixed(0)} min in ${input.without.length} games without him`;
  };
  const keep = (angle: StatMatchedAngle): StatMatchedAngle | null => {
    const field = angle.market === "3pm" ? "threes" : angle.market;
    if (numbersLift(meanStat(input.without, field), meanStat(input.baseline, field))) {
      return { ...angle, headline: headlineFor(angle.market) };
    }
    if (angle.market === "ast" || angle.market === "pts") {
      if (numbersLift(meanUsage(input.without), meanUsage(input.baseline))) {
        return { ...angle, headline: usageLine() };
      }
    }
    if (angle.market === "3pm" && numbersLift(meanAttempts(input.without, "fg3a"), meanAttempts(input.baseline, "fg3a"))) {
      return { ...angle, headline: threePointAttemptLine() };
    }
    return null;
  };
  if (!input.lifts) {
    if ((input.withSample ?? 0) > 0) return [];
    const stat = headlineAbsenceMarket(input.headline);
    if (!stat) return [];
    if (absenceHeadlineIsFlat(input.headline)) {
      const play = stat === "reb" ? "R2" : stat === "ast" ? "R4" : "R1";
      const usageAngle = keep({ play, market: stat, headline: input.headline });
      if (usageAngle) return [usageAngle];
      return [];
    }
    const angle = keep({ play: "R1", market: stat, headline: input.headline });
    return angle ? [angle] : [];
  }
  const lifts = input.lifts;
  const out: StatMatchedAngle[] = [];
  const pts = lifts.fga >= T.minFgaLift || lifts.usage >= T.minPtsUsageLift;
  const absentRebBig =
    (input.absentRebPerMin ?? 0) >= 0.11 && (input.absentMins ?? 0) >= T.minAbsentUsualMinutes;
  const reb =
    (lifts.reb >= T.minRebLift &&
      (lifts.min >= T.minMinutesLift * 0.8 || lifts.rebChances >= T.minRebLift)) ||
    (absentRebBig && lifts.min >= 3 && lifts.min >= T.minMinutesLift * 0.6);
  const ast = lifts.ast >= T.minAstLift || lifts.usage >= T.minPtsUsageLift;
  const threes = lifts.fg3a >= T.min3paLift;
  if (pts) out.push({ play: "R3", market: "pts", headline: headlineFor("pts") });
  if (reb) out.push({ play: "R2", market: "reb", headline: headlineFor("reb") });
  if (ast) out.push({ play: "R4", market: "ast", headline: headlineFor("ast") });
  if (threes) out.push({ play: "R3", market: "3pm", headline: headlineFor("3pm") });
  const headlineStat = headlineAbsenceMarket(input.headline);
  if (headlineStat && !out.some((a) => a.market === headlineStat)) {
    const field = headlineStat === "3pm" ? "threes" : headlineStat;
    const gameLift = meanStat(input.without, field) - meanStat(input.baseline, field);
    if (gameLift > 0.5) {
      const play = headlineStat === "reb" ? "R2" : headlineStat === "ast" ? "R4" : "R3";
      out.push({ play, market: headlineStat, headline: input.headline });
    }
  }
  return out.flatMap((angle) => {
    const kept = keep(angle);
    return kept ? [kept] : [];
  });
}

export function volumeFirstReason(lifts: VolumeLifts, absentLabel: string, market?: PickLeg["market"]): string {
  const parts: string[] = [];
  if (lifts.min >= 1.5) parts.push(`+${lifts.min.toFixed(0)} min without ${absentLabel}`);
  if (lifts.fga >= 0.08) parts.push(`Shot volume up without ${absentLabel}`);
  if (lifts.usage >= 0.08) parts.push(`usage +${(lifts.usage * 48).toFixed(1)}/48`);
  if (lifts.reb >= 0.06) parts.push(`reb +${(lifts.reb * 32).toFixed(1)}/32`);
  if (lifts.ast >= 0.04) parts.push(`ast +${(lifts.ast * 32).toFixed(1)}/32`);
  if (lifts.fg3a >= 0.04) parts.push(`3PA up`);
  if (lifts.trackingSource === "nba") {
    if (lifts.potAst > 0 && (market === "ast" || !market)) parts.push("potential ast lift (tracking)");
    if (lifts.rebChances > 0 && (market === "reb" || !market)) parts.push("reb chances lift (tracking)");
  } else if (lifts.trackingSource === "espn") {
    parts.push("no NBA tracking — log volume only");
  }
  if (!parts.length) {
    parts.push(
      lifts.withoutN >= 2
        ? `${absentLabel} out — ${lifts.withoutN} games without them`
        : `${absentLabel} out — limited without sample`
    );
  }
  return parts.join(" · ");
}

/** Typical raw volume score for a confirmed absence lift (maps into 0–78 leg-strength band). */
export const ENGINE_STRENGTH_VOL_MULT = 4.2;

export function engineStrengthScore(lifts: VolumeLifts, extras: { r7?: boolean; r8?: boolean } = {}): number {
  const vol =
    Math.max(0, lifts.min / 12) +
    Math.max(0, lifts.usage * 4) +
    Math.max(0, lifts.fga * 3) +
    Math.max(0, lifts.reb * 5) +
    Math.max(0, lifts.ast * 4) +
    (lifts.trackingSource === "nba" ? (lifts.potAst + lifts.rebChances) * T.trackingLiftWeight : 0);
  const raw =
    vol * T.strengthVolumeWeight +
    lifts.confidence * 25 * T.strengthConfidenceWeight +
    lifts.recency * 15 * T.strengthRecencyWeight +
    lifts.consistency * 10 +
    (extras.r7 ? 18 : 0) +
    (extras.r8 ? 12 : 0);
  return Math.min(100, Math.round(raw));
}

/** Volume-only component for card strength (scaled so golden/PIT tags use most of 0–100). */
export function engineStrengthScoreScaled(
  lifts: VolumeLifts,
  extras: { r7?: boolean; r8?: boolean } = {}
): number {
  return Math.min(78, Math.round(engineStrengthScore(lifts, extras) * ENGINE_STRENGTH_VOL_MULT));
}

function eligibleProjectionAbsent(
  inj: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): boolean {
  const logs = logsByPlayer.get(inj.playerId) ?? [];
  const usual = usualMinutes(logs);
  if (usual > 0 && usual < T.minAbsentUsualMinutes) return false;
  const teamGames = teamGamesForAbsent(logs, logsByPlayer, teamPlayerIds);
  if (!["Out", "Doubtful"].includes(inj.status)) return false;
  if (inj.source && !/official|espn/i.test(inj.source) && inj.status === "Doubtful") {
    /* allow espn doubtful */
  }
  return true;
}

function withoutSampleBlendWeight(n: number): number {
  if (n < 2) return 0.25;
  if (n === 2) return 0.35;
  if (n === 3) return 0.55;
  if (n === 4) return 0.7;
  return 0.85;
}

function promotionFromWithout(without: PlayerGameLog[]): boolean {
  if (without.length < 2) return false;
  const recent = [...without].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
  const avgMin = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  const started = recent.filter(
    (g) => g.started === true || (g.started !== false && g.minutes >= 20)
  ).length;
  return started >= T.r1StartedOfLast2 || avgMin >= T.r1PromotedMin;
}

function maxProbePpDelta(
  preStats: ProjectedStats,
  projected: ProjectedStats,
  logs: PlayerGameLog[]
): number {
  let max = 0;
  for (const { market, line } of PROBE_LINES) {
    const pre = rawModelProbability(market, line, preStats, logs);
    const post = rawModelProbability(market, line, projected, logs);
    if (pre == null || post == null) continue;
    max = Math.max(max, Math.abs(post - pre));
  }
  return max;
}

function capBlendForMaxPp(
  preStats: ProjectedStats,
  seasonRates: PerMinuteRates,
  withoutRates: PerMinuteRates,
  targetMinutes: number,
  blendW: number,
  logs: PlayerGameLog[],
  playerName: string
): {
  projected: ProjectedStats;
  blendedRates: PerMinuteRates;
  cappedLegs: string[];
} {
  let w = blendW;
  const cappedLegs: string[] = [];
  for (let step = 0; step < 12; step++) {
    const blendedRates: PerMinuteRates = {
      pts: seasonRates.pts * (1 - w) + withoutRates.pts * w,
      reb: seasonRates.reb * (1 - w) + withoutRates.reb * w,
      ast: seasonRates.ast * (1 - w) + withoutRates.ast * w,
      threes: seasonRates.threes * (1 - w) + withoutRates.threes * w,
    };
    const projected = projectBaseline(blendedRates, targetMinutes);
    projected.minutes = targetMinutes;
    const maxPp = maxProbePpDelta(preStats, projected, logs);
    if (maxPp <= T.maxAbsencePp + 1e-9) {
      return { projected, blendedRates, cappedLegs };
    }
    if (w <= 0.05) {
      for (const { market, line } of PROBE_LINES) {
        const pre = rawModelProbability(market, line, preStats, logs);
        const post = rawModelProbability(market, line, projected, logs);
        if (pre != null && post != null && Math.abs(post - pre) > T.maxAbsencePp) {
          cappedLegs.push(
            `${playerName} ${market} ${line}+ Δ${Math.round((post - pre) * 1000) / 10}pp`
          );
        }
      }
      return { projected: { ...preStats }, blendedRates: { ...seasonRates }, cappedLegs };
    }
    w *= 0.72;
  }
  return {
    projected: { ...preStats },
    blendedRates: { ...seasonRates },
    cappedLegs: [`${playerName}: absence blend capped at 25pp`],
  };
}

export type AbsenceProjectionTeamInput = {
  players: PlayerProfile[];
  injuries: InjuryEntry[];
  gameLogsByPlayer: Map<string, PlayerGameLog[]>;
  adjusted: Map<string, ProjectedStats>;
  rates: Map<string, PerMinuteRates>;
  reasons: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
};

export function applyTeamAbsenceProjection(
  input: AbsenceProjectionTeamInput
): Map<string, AbsenceProjectionPlayerMeta> {
  const meta = new Map<string, AbsenceProjectionPlayerMeta>();
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  if (!outs.length) return meta;

  const teamPlayerIds = input.players.map((p) => p.id);
  const eligibleOuts = outs.filter((i) =>
    eligibleProjectionAbsent(i, input.gameLogsByPlayer, teamPlayerIds)
  );
  if (!eligibleOuts.length) return meta;

  const outIds = eligibleOuts.map((i) => i.playerId);
  const beneficiaries = input.players.filter((p) => !outIds.includes(p.id));
  if (!beneficiaries.length) return meta;

  for (const p of beneficiaries) {
    const cur = input.adjusted.get(p.id);
    const baseRates = input.rates.get(p.id);
    if (!cur || !baseRates || cur.minutes < 8) continue;

    const tmLogs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    const ranked = rankAbsencesForBeneficiary({
      beneficiaryName: p.name,
      beneficiaryLogs: tmLogs,
      teamId: p.teamId,
      outs: eligibleOuts,
      logsByPlayer: input.gameLogsByPlayer,
      playerId: p.id,
      rootDir: input.rootDir,
      slateDate: input.slateDate,
      teamPlayerIds,
    });
    if (!ranked) continue;
    const primaryAbsentLabel = playerLastName(ranked.injury.playerName);
    const snippet = ranked.headline;
    const quoteLogs = input.gameLogsByPlayer.get(ranked.injury.playerId) ?? [];
    const highUsage = absentPlayerHighUsage(quoteLogs, {
      teamId: p.teamId,
      teammateLogs: teammateLogsFor(ranked.injury.playerId, p.teamId, input.gameLogsByPlayer),
    });
    const quotedStat = headlineAbsenceMarket(snippet);
    const quoteAbsentLogs = input.gameLogsByPlayer.get(ranked.injury.playerId) ?? [];
    const quoteBaseline = comparisonBaselineForAbsence(
      tmLogs,
      ranked.withGames,
      quoteAbsentLogs,
      input.gameLogsByPlayer,
      teamPlayerIds
    );
    const quoteAbsence =
      !ranked.roleChange &&
      (highUsage ||
        absenceHeadlinePassesMainPlayLiftGate(snippet) ||
        (quotedStat != null && lowUsageMinutesAngle(quotedStat, ranked.without, quoteBaseline)));

    if (!ranked.lifts) {
      if (quoteAbsence) {
        const arr = input.reasons.get(p.id) ?? [];
        if (!arr.includes(snippet)) arr.unshift(snippet);
        input.reasons.set(p.id, arr);
      }
      meta.set(p.id, {
        absenceAdjusted: false,
        withoutSampleGames: ranked.without.length,
        absentLabel: primaryAbsentLabel,
        absentPlayerId: ranked.injury.playerId,
        reasonSnippet: snippet,
        quoteOnLegs: quoteAbsence,
        preStats: { ...cur },
        volumeLine: snippet,
      });
      continue;
    }

    const without = ranked.without;
    const withoutMin = recentWeightedAvg(without, (g) => g.minutes);
    let blendW = withoutSampleBlendWeight(without.length);
    if (promotionFromWithout(without)) blendW = Math.min(0.88, blendW + 0.12);
    const seasonMin = cur.minutes;
    let newMin = seasonMin * (1 - blendW) + withoutMin * blendW;
    const promoted = promotionFromWithout(without);
    if (promoted) {
      newMin = Math.max(newMin, Math.min(withoutMin, T.maxBeneficiaryMinutes), 27);
    }
    newMin = Math.min(T.maxBeneficiaryMinutes, Math.max(seasonMin, newMin));

    const withoutRates: PerMinuteRates = {
      pts: perMinuteMarketPick(without, "pts"),
      reb: perMinutePick(without, (g) => g.reb),
      ast: perMinutePick(without, (g) => g.ast),
      threes: perMinutePick(without, (g) => g.threes ?? 0),
    };

    const preStats: ProjectedStats = { ...cur };
    const finalMin = Math.min(T.maxBeneficiaryMinutes, Math.max(seasonMin, newMin));
    const { projected, blendedRates, cappedLegs } = capBlendForMaxPp(
      preStats,
      baseRates,
      withoutRates,
      finalMin,
      blendW,
      tmLogs,
      p.name
    );
    if (cappedLegs.length) {
      for (const line of cappedLegs) console.log(`absence-angle: capped ${line}`);
    }
    projected.minutes = finalMin;
    const absentLogs = input.gameLogsByPlayer.get(ranked.injury.playerId) ?? [];
    const absentRates = perMinuteRates(absentLogs);
    const absentRebBig =
      (absentRates?.reb ?? 0) >= 0.11 &&
      projectedMinutes(logsForModelRates(absentLogs)) >= T.minAbsentUsualMinutes;
    if (promoted && absentRebBig && without.length >= LIFT_SAMPLE_MIN) {
      const withoutAvgReb = without.reduce((s, g) => s + g.reb, 0) / without.length;
      const withoutRebRate =
        without.reduce((s, g) => s + g.reb, 0) /
        Math.max(1, without.reduce((s, g) => s + g.minutes, 0));
      projected.reb = Math.max(
        projected.reb,
        finalMin * (withoutRebRate * blendW + baseRates.reb * (1 - blendW)),
        withoutAvgReb * 1.28
      );
    }

    const moved =
      Math.abs(projected.minutes - preStats.minutes) >= 0.75 ||
      Math.abs(projected.reb - preStats.reb) >= 0.4 ||
      Math.abs(projected.pts - preStats.pts) >= 0.5 ||
      Math.abs(projected.ast - preStats.ast) >= 0.4;

    if (!moved) {
      if (quoteAbsence) {
        const arr = input.reasons.get(p.id) ?? [];
        if (!arr.includes(snippet)) arr.unshift(snippet);
        input.reasons.set(p.id, arr);
      }
      meta.set(p.id, {
        absenceAdjusted: false,
        withoutSampleGames: without.length,
        absentLabel: primaryAbsentLabel,
        absentPlayerId: ranked.injury.playerId,
        reasonSnippet: snippet,
        quoteOnLegs: quoteAbsence,
        preStats,
        volumeLine: snippet,
      });
      continue;
    }

    input.adjusted.set(p.id, projected);
    input.rates.set(p.id, blendedRates);

    if (quoteAbsence) {
      const arr = input.reasons.get(p.id) ?? [];
      if (!arr.includes(snippet)) arr.unshift(snippet);
      input.reasons.set(p.id, arr);
    }

    meta.set(p.id, {
      absenceAdjusted: true,
      withoutSampleGames: without.length,
      absentLabel: primaryAbsentLabel,
      absentPlayerId: ranked.injury.playerId,
      reasonSnippet: snippet,
      quoteOnLegs: quoteAbsence,
      preStats,
      engineScore: engineStrengthScore(ranked.lifts),
      volumeLine: snippet,
    });
  }

  return meta;
}

export function enrichAbsencePlaybookReasons(
  picks: PickLegType[],
  metaByPlayer: Map<string, AbsenceProjectionPlayerMeta>
): void {
  for (const leg of picks) {
    const playTag = leg.tags.find((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (!playTag) continue;
    const play = playTag.slice(PLAYBOOK_TAG_PREFIX.length);
    if (play !== "R1" && play !== "R2" && play !== "R3" && play !== "R4") continue;
    const m = metaByPlayer.get(leg.playerId);
    if (!m?.reasonSnippet) continue;
    const quoted = m.volumeLine ?? m.reasonSnippet;
    if (absenceHeadlineIsFlat(quoted)) continue;
    const quotedStat = headlineAbsenceMarket(quoted);
    if (quotedStat && quotedStat !== leg.market) continue;
    if (!leg.reasons.some((r) => (typeof r === "string" ? r : r.text) === quoted)) {
      leg.reasons = [{ type: "injury" as const, text: quoted }, ...(leg.reasons ?? [])].slice(0, 5);
    }
    leg.reasonLine = quoted;
  }
}

/** Stat the ranked headline quotes, so the sentence lands on that market. */
export function headlineAbsenceMarket(snippet: string): HeadlineStat | null {
  const arrow = snippet.match(/\d+\.\d+ (pts|reb|ast|3pm) in /);
  if (
    arrow?.[1] === "pts" ||
    arrow?.[1] === "reb" ||
    arrow?.[1] === "ast" ||
    arrow?.[1] === "3pm"
  ) {
    return arrow[1];
  }
  const plain = snippet.match(/averages \d+\.\d+ (pts|reb|ast|3pm)/);
  if (
    plain?.[1] === "pts" ||
    plain?.[1] === "reb" ||
    plain?.[1] === "ast" ||
    plain?.[1] === "3pm"
  ) {
    return plain[1];
  }
  const match = snippet.match(/\d+\.\d+ (pts|reb|ast|3pm),/);
  if (match?.[1] === "pts" || match?.[1] === "reb" || match?.[1] === "ast" || match?.[1] === "3pm") {
    return match[1];
  }
  return null;
}

/**
 * The ranked absence is the reason even when playbook guardrails decline the tag.
 * Form lines stay in `reasons`; the headline leads the line for that stat.
 */
export function applyRankedAbsenceHeadlines(
  picks: PickLegType[],
  metaByPlayer: Map<string, AbsenceProjectionPlayerMeta>
): void {
  for (const leg of picks) {
    const meta = metaByPlayer.get(leg.playerId);
    const named =
      / out:/i.test(leg.reasonLine ?? "") ||
      (leg.reasons ?? []).some((reason) => / out:/i.test(typeof reason === "string" ? reason : reason.text));
    if (meta?.quoteOnLegs === false && !named) continue;
    const snippet = meta?.reasonSnippet;
    if (!snippet || absenceHeadlineIsFlat(snippet)) continue;
    if (!absenceHeadlinePassesMainPlayLiftGate(snippet)) continue;
    const stat = headlineAbsenceMarket(snippet);
    if (stat && leg.market !== stat) continue;
    const playForStat =
      stat === "reb" ? "R2" : stat === "ast" ? "R4" : stat === "pts" || stat === "3pm" ? "R3" : null;
    if (
      playForStat &&
      absenceHeadlinePassesMainPlayLiftGate(snippet) &&
      !(leg.tags ?? []).some((tag) => tag.startsWith(`${PLAYBOOK_TAG_PREFIX}R`))
    ) {
      leg.tags = [...(leg.tags ?? []), `${PLAYBOOK_TAG_PREFIX}${playForStat}`];
    }
    if (leg.reasonLine?.includes(snippet)) {
      leadNamedAngleReason(leg);
      continue;
    }
    const absent = snippet.split(" out:")[0];
    if (absent && leg.reasonLine?.includes(`${absent} out`)) {
      leadNamedAngleReason(leg);
      continue;
    }
    leg.reasonLine = snippet;
    const already = (leg.reasons ?? []).some((r) => (typeof r === "string" ? r : r.text) === snippet);
    if (!already) {
      leg.reasons = [{ type: "injury" as const, text: snippet }, ...(leg.reasons ?? [])].slice(0, 5);
    }
    leadNamedAngleReason(leg);
  }
}

function teamNameForInjury(
  inj: InjuryEntry,
  picks: PickLeg[],
  slate: SlateGame[]
): string {
  if (inj.teamName?.trim()) return inj.teamName;
  const byPick = picks.find((p) => p.playerId === inj.playerId);
  if (byPick?.team) return byPick.team;
  for (const g of slate) {
    if (g.homeTeamId === inj.teamId) return g.homeTeam;
    if (g.awayTeamId === inj.teamId) return g.awayTeam;
  }
  return "";
}

export function detectEngineAbsenceSituations(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  rosterIdsByTeam?: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
}): PlaybookSituation[] {
  const out: PlaybookSituation[] = [];
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));

  const picksByTeam = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = picksByTeam.get(p.team) ?? [];
    arr.push(p);
    picksByTeam.set(p.team, arr);
  }

  function teamIdForName(name: string): string {
    for (const g of input.slate) {
      if (g.homeTeam === name) return g.homeTeamId;
      if (g.awayTeam === name) return g.awayTeamId;
    }
    return "";
  }

  for (const [teamName, teamPicks] of picksByTeam) {
    const teamId = teamIdForName(teamName);
    const rosterIds = [
      ...new Set([
        ...teamPicks.map((p) => p.playerId),
        ...(input.rosterIdsByTeam?.get(teamName) ?? []),
        ...(teamId ? input.rosterIdsByTeam?.get(teamId) ?? [] : []),
      ]),
    ];
    const teamOuts = outs.filter((inj) => teamNameForInjury(inj, input.picks, input.slate) === teamName);
    const eligible = teamOuts.filter((inj) =>
      eligibleProjectionAbsent(inj, input.logsByPlayer, rosterIds)
    );
    for (const benId of rosterIds) {
      if (eligible.some((inj) => inj.playerId === benId)) continue;
      const benLogs = input.logsByPlayer.get(benId) ?? [];
      if (!benLogs.length) continue;
      if (!isRotationRelevantForAbsenceAngle(benLogs)) continue;
      const name = input.picks.find((p) => p.playerId === benId)?.playerName ?? benId;
      const ranked = rankAbsencesForBeneficiary({
        beneficiaryName: name,
        beneficiaryLogs: benLogs,
        teamId,
        outs: eligible,
        logsByPlayer: input.logsByPlayer,
        playerId: benId,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
        teamPlayerIds: rosterIds,
      });
      if (!ranked) continue;
      const absentLogs = input.logsByPlayer.get(ranked.injury.playerId) ?? [];
      const baseline = comparisonBaselineForAbsence(
        benLogs,
        ranked.withGames,
        absentLogs,
        input.logsByPlayer,
        rosterIds
      );
      const absentRates = perMinuteRates(absentLogs);
      const absentMins = projectedMinutes(logsForModelRates(absentLogs));
      const rotationCtx = {
        teamId,
        teammateLogs: teammateLogsFor(ranked.injury.playerId, teamId, input.logsByPlayer),
      };
      const absentUsageShare = seasonUsageShare(absentLogs, rotationCtx);
      const highUsage = absentPlayerHighUsage(absentLogs, rotationCtx);
      const slateUsageShare = seasonUsageShare(absentLogs, {
        teamId,
        teammateLogs: teammateLogsForRoster(
          ranked.injury.playerId,
          teamId,
          input.logsByPlayer,
          rosterIds
        ),
      });
      const angles = statMatchedAngles({
        lifts: ranked.lifts,
        headline: ranked.headline,
        without: ranked.without,
        baseline,
        absentName: ranked.injury.playerName,
        beneficiaryName: name,
        absentRebPerMin: absentRates?.reb,
        absentMins,
        withSample: ranked.withGames.length,
        absentUsualMinutes: usualMinutes(logsForModelRates(absentLogs)),
        allowFlatLongTermOut:
          ranked.withGames.length === 0 &&
          passesAbsenceRotationGate(absentLogs, rotationCtx) &&
          usualMinutes(logsForModelRates(absentLogs)) + 1e-9 >= 20 &&
          absentQualifiesFlatLongTermOut(
            absentLogs,
            input.logsByPlayer,
            rosterIds,
            input.slateDate
          ) &&
          (slateUsageShare + 1e-9 >= CO_ABSENT_MIN_USAGE_SHARE ||
            absentPlayerHighUsage(absentLogs, rotationCtx)),
      })
        .filter((angle) => absenceHeadlinePassesMainPlayLiftGate(angle.headline))
        .filter((angle) => {
        if (highUsage) return true;
        if (lowUsageMinutesAngle(angle.market, ranked.without, baseline)) return true;
        return (
          passesAbsenceRotationGate(absentLogs, rotationCtx) &&
          ranked.withGames.length <= 2 &&
          (absentUsageShare + 1e-9 >= CO_ABSENT_MIN_USAGE_SHARE ||
            usualMinutes(logsForModelRates(absentLogs)) + 1e-9 >=
              T.minAbsentUsualMinutes)
        );
      });
      if (!angles.length) continue;
      const causeId = ranked.injury.playerId;
      const benPick = teamPicks.find((p) => p.playerId === benId);
      for (const angle of angles) {
        const evidence = [angle.headline];
        if (ranked.lifts?.trackingSource === "espn") evidence.push("no tracking");
        if (ranked.lifts?.trackingSource === "nba") evidence.push("nba tracking");
        out.push({
          play: angle.play,
          team: teamName,
          gameId: benPick?.gameId ?? ranked.injury.gameId,
          headline: angle.headline,
          causePlayerIds: [causeId],
          beneficiaryPlayerIds: [benId],
          evidence,
          markets: [angle.market],
        });
      }
    }
  }

  for (const inj of input.injuries) {
    if (inj.status !== "Probable" && inj.status !== "Questionable") continue;
    const teamName = teamNameForInjury(inj, input.picks, input.slate);
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const mins = projectedMinutes(logsForModelRates(logs));
    if (qualifiesStarter(logs, mins)) continue;
    const starter = input.picks.find((p) => p.playerId === inj.playerId && p.starterEligible);
    if (starter) {
      out.push({
        play: "R1",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} promoted starter`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: [inj.playerId],
        evidence: ["starting tonight"],
      });
    }
  }

  const seen = new Set<string>();
  return out.filter((r) => {
    const key = `${r.play}|${r.team}|${r.causePlayerIds.join(",")}|${r.beneficiaryPlayerIds.join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function legPassesEnginePlay(
  leg: PickLeg,
  situations: PlaybookSituation[]
): PlaybookPlayId | null {
  for (const s of situations) {
    if (s.team !== leg.team) continue;
    if (s.gameId && leg.gameId !== s.gameId) continue;
    if (!s.beneficiaryPlayerIds.includes(leg.playerId)) continue;
    if (s.play === "R3" && leg.market !== "pts" && leg.market !== "3pm") continue;
    if (s.play === "R2" && leg.market !== "reb") continue;
    if (s.play === "R4" && leg.market !== "ast") continue;
    const lifts = s.evidence.join(" ");
    if (!lifts && s.play !== "R1") continue;
    return s.play;
  }
  return null;
}

export function absenceStrengthForLeg(
  leg: PickLeg,
  lifts: VolumeLifts | null,
  play: PlaybookPlayId | null
): number {
  if (!lifts) return 0;
  const base = engineStrengthScoreScaled(lifts, { r7: play === "R7" });
  const playBoost =
    play === "R2" ? 14 : play === "R3" ? 10 : play === "R4" ? 12 : play === "R1" ? 8 : 0;
  let score = base + playBoost;
  if (!outcomeStrong(leg.market, lifts)) score = Math.round(score * 0.9);
  return Math.min(100, score);
}

export function buildBeneficiaryEngineRows(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
}): BeneficiaryEngineRow[] {
  const rows: BeneficiaryEngineRow[] = [];
  const outsByTeam = new Map<string, InjuryEntry[]>();
  for (const inj of input.injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const arr = outsByTeam.get(inj.teamId) ?? [];
    arr.push(inj);
    outsByTeam.set(inj.teamId, arr);
  }
  for (const [teamId, teamOuts] of outsByTeam) {
    const teamIds = input.teamPlayerIdsByTeam.get(teamId) ?? [];
    const eligible = teamOuts.filter((inj) =>
      eligibleProjectionAbsent(inj, input.logsByPlayer, teamIds)
    );
    for (const benId of teamIds) {
      if (eligible.some((inj) => inj.playerId === benId)) continue;
      const benLogs = input.logsByPlayer.get(benId) ?? [];
      if (!benLogs.length || !isRotationRelevantForAbsenceAngle(benLogs)) continue;
      const name = input.picks.find((p) => p.playerId === benId)?.playerName ?? benId;
      const ranked = rankAbsencesForBeneficiary({
        beneficiaryName: name,
        beneficiaryLogs: benLogs,
        teamId,
        outs: eligible,
        logsByPlayer: input.logsByPlayer,
        playerId: benId,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
        teamPlayerIds: teamIds,
      });
      if (!ranked?.lifts) continue;
      const plays = playsForLifts(ranked.lifts);
      rows.push({
        beneficiaryId: benId,
        beneficiaryName: name,
        absentIds: [ranked.injury.playerId],
        absentLabels: [playerLastName(ranked.injury.playerName)],
        lifts: ranked.lifts,
        plays,
        reasonLine: ranked.headline,
        strength: engineStrengthScore(ranked.lifts),
      });
    }
  }
  return rows.sort((a, b) => b.strength - a.strength);
}

export { outcomeStrong };

/** Teammates priced off a news absence must clear this projected role. */
export const NEWS_BENEFICIARY_MIN_MINUTES = 28;

export type NewsBeneficiary = {
  playerId: string;
  playerName: string;
  projectedStarter: boolean;
  projectedMinutes: number;
  withoutGames: number;
  withGames: number;
  minutes: number;
  usage: number;
  pts: number;
  ast: number;
  reb: number;
  fg3a: number;
  rankScore: number;
  evidence: string;
};

export function absenceSamples(
  beneficiaryLogs: PlayerGameLog[],
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): { without: PlayerGameLog[]; with: PlayerGameLog[] } | null {
  const without = withoutGamesForSingleAbsent(beneficiaryLogs, absentId, logsByPlayer);
  const withG = withGamesForSingleAbsent(beneficiaryLogs, absentId, logsByPlayer);
  if (without.length < LIFT_SAMPLE_MIN || withG.length < LIFT_SAMPLE_MIN) return null;
  if (recentWeightedAvg(without, (g) => g.minutes) < T.minBeneficiaryMinutesWithout) return null;
  return { without, with: withG };
}

function meanOf(games: PlayerGameLog[], pick: (g: PlayerGameLog) => number): number {
  if (!games.length) return 0;
  return games.reduce((sum, g) => sum + pick(g), 0) / games.length;
}

function usagePerGame(g: PlayerGameLog): number {
  const attempts = (g.fga ?? 0) + 0.44 * (g.fta ?? 0);
  return attempts > 0 ? attempts : (coalescePts(g.pts) ?? 0) * 0.45;
}

/**
 * Top teammates who absorb a news absence. Ranked and shrunk. A teammate
 * needs 3 games with the absent player and 3 without, and must be a projected
 * starter or projected for 28+ minutes.
 */
export function rankNewsBeneficiaries(input: {
  absentId: string;
  absentName: string;
  teammates: {
    playerId: string;
    playerName: string;
    logs: PlayerGameLog[];
    projectedMinutes: number;
    projectedStarter: boolean;
  }[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  /** Before the news: 3 games with and 3 without, stat-matched, no 28-minute floor. */
  statMatchedOnly?: boolean;
}): NewsBeneficiary[] {
  const ranked: NewsBeneficiary[] = [];
  for (const mate of input.teammates) {
    if (mate.playerId === input.absentId) continue;
    const role = input.statMatchedOnly
      ? isRotationRelevantForAbsenceAngle(mate.logs)
      : mate.projectedStarter || mate.projectedMinutes + 1e-9 >= NEWS_BENEFICIARY_MIN_MINUTES;
    if (!role) continue;
    const samples = absenceSamples(mate.logs, input.absentId, input.logsByPlayer);
    if (!samples) continue;
    const lifts = computeVolumeLifts({
      beneficiaryLogs: mate.logs,
      absentId: input.absentId,
      logsByPlayer: input.logsByPlayer,
      playerId: mate.playerId,
    });
    const matched = input.statMatchedOnly
      ? statMatchedAngles({
          lifts,
          headline: "",
          without: samples.without,
          baseline: samples.with,
          absentName: input.absentName,
          beneficiaryName: mate.playerName,
          withSample: samples.with.length,
        })
      : [];
    if (input.statMatchedOnly && !matched.length) continue;
    const shrunkMin = (lifts?.min ?? 0) * liftShrinkWeight(samples.without.length);
    const usageShare = seasonUsageShare(mate.logs, {
      teammateLogs: input.teammates
        .filter((t) => t.playerId !== mate.playerId)
        .map((t) => t.logs),
    });
    const score = absenceRankScore(
      usageShare,
      Math.max(0, shrunkMin) + Math.max(0, lifts?.pts ?? 0) + Math.max(0, lifts?.ast ?? 0),
      lifts?.confidence ?? confidenceFromSample(samples.without.length)
    );
    const minutes = meanOf(samples.without, (g) => g.minutes);
    const pts = meanOf(samples.without, (g) => coalescePts(g.pts));
    const ast = meanOf(samples.without, (g) => g.ast);
    const reb = meanOf(samples.without, (g) => g.reb);
    const fg3a = meanOf(samples.without, (g) => g.fg3a ?? 0);
    ranked.push({
      playerId: mate.playerId,
      playerName: mate.playerName,
      projectedStarter: mate.projectedStarter,
      projectedMinutes: mate.projectedMinutes,
      withoutGames: samples.without.length,
      withGames: samples.with.length,
      minutes,
      usage: meanOf(samples.without, usagePerGame),
      pts,
      ast,
      reb,
      fg3a,
      rankScore: score,
      evidence:
        matched[0]?.headline ??
        `${input.absentName} out: ${mate.playerName} ${pts.toFixed(1)} pts, ${minutes.toFixed(0)} min in ${samples.without.length} games without him`,
    });
  }
  ranked.sort((a, b) => b.rankScore - a.rankScore || b.pts - a.pts);
  if (ranked.length || !input.statMatchedOnly) return ranked.slice(0, 3);
  const last = input.absentName.split(" ").pop() ?? input.absentName;
  const projected = input.teammates
    .filter((mate) => mate.playerId !== input.absentId && isRotationRelevantForAbsenceAngle(mate.logs))
    .map((mate) => {
      const played = mate.logs.filter((game) => (game.minutes ?? 0) >= 1);
      const pts = played.length ? played.reduce((sum, game) => sum + coalescePts(game.pts), 0) / played.length : 0;
      const minutes = played.length
        ? played.reduce((sum, game) => sum + game.minutes, 0) / played.length
        : 0;
      return { mate, pts, minutes };
    })
    .sort((a, b) => b.pts - a.pts)
    .slice(0, 3);
  return projected.map(({ mate, pts, minutes }) => ({
    playerId: mate.playerId,
    playerName: mate.playerName,
    projectedStarter: mate.projectedStarter,
    projectedMinutes: mate.projectedMinutes,
    withoutGames: 0,
    withGames: mate.logs.length,
    minutes,
    usage: 0,
    pts,
    ast: 0,
    reb: 0,
    fg3a: 0,
    rankScore: pts,
    evidence: `If ${last} sits: ${mate.playerName} ${pts.toFixed(1)} pts/game, ${minutes.toFixed(0)} min`,
  }));
}

/**
 * Missed games below this use a role-overlap prior. At this count the
 * with/without sample is the whole estimate.
 */
export const REDISTRIBUTION_FULL_SAMPLE = 3;
/** A starter at or above this team usage share must leave a beneficiary. */
export const HIGH_USAGE_SHARE = 0.25;

const REDISTRIBUTION_ABSORB = 0.85;
const REDISTRIBUTION_SAME_ROLE = 0.85;
const REDISTRIBUTION_OPEN = 0.15;
const REDISTRIBUTION_ROTATION_MIN = 12;
const PRIOR_CAPS = { minutes: 12, pts: 8, reb: 4, ast: 4, usage: 6 };
const SHOW_CUTS = { minutes: 1.5, pts: 1, reb: 1, ast: 1, usage: 1.2 };
const RELAX_CUTS = { minutes: 0.5, pts: 0.5, reb: 0.3, ast: 0.3, usage: 0.6 };

export type RedistributionLifts = {
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  usage: number;
};

export type RedistributionBeneficiary = {
  playerId: string;
  playerName: string;
  minutesLift: number;
  usageLift: number;
  ptsLift: number;
  rebLift: number;
  astLift: number;
  sampleGames: number;
  sampleWeight: number;
  line: string;
};

export type UsageRedistribution = {
  missedGames: number;
  usageShare: number;
  starter: boolean;
  otherHighUsageOut: boolean;
  beneficiaries: RedistributionBeneficiary[];
  /** Plain sentence when a high-usage starter leaves nobody. */
  emptyLine: string | null;
  /** GitHub annotation for the same case. Not for the panel. */
  warning: string | null;
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Attempts per game he played, so a current absence does not shrink the share. */
function perGameUsage(logs: PlayerGameLog[], teamId?: string): number {
  const scoped = !!teamId && logs.some((game) => game.teamId === teamId);
  const played: PlayerGameLog[] = [];
  for (const game of logs) {
    if ((game.minutes ?? 0) < 1) continue;
    const day = (game.date ?? "").slice(0, 10);
    if (day && day < NBA_SEASON_OPENING_UTC) continue;
    if (scoped && game.teamId !== teamId) continue;
    played.push(game);
  }
  if (!played.length) return 0;
  let volume = 0;
  for (const game of played) {
    const attempts = (game.fga ?? 0) + 0.44 * (game.fta ?? 0);
    volume += attempts > 0 ? attempts : (coalescePts(game.pts) ?? 0) * 0.45;
  }
  return volume / played.length;
}

/**
 * On-court usage: his attempts per minute divided by the rotation's attempts
 * per minute. 25% is a primary option, not a share of every bench shot.
 */
function teamUsageShare(logs: PlayerGameLog[], others: PlayerGameLog[][], teamId?: string): number {
  const pool = [logs];
  for (const mate of others) {
    if (usualMinutes(mate) >= REDISTRIBUTION_ROTATION_MIN) pool.push(mate);
  }
  let teamAttempts = 0;
  for (const row of pool) teamAttempts += perGameUsage(row, teamId);
  const attempts = perGameUsage(logs, teamId);
  const minutes = usualMinutes(logs);
  if (minutes < 1 || teamAttempts < 1) return 0;
  return (attempts / minutes) / (teamAttempts / 48);
}

function perGameAverage(logs: PlayerGameLog[], pick: (g: PlayerGameLog) => number): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  return played.reduce((sum, game) => sum + pick(game), 0) / played.length;
}

function roleWeights(position: string | undefined, logs: PlayerGameLog[]): Record<PositionBucket, number> {
  if (position && position.trim()) return positionBucketWeights(position);
  const played = logsForModelRates(logs);
  let ast = 0;
  let reb = 0;
  let pts = 0;
  for (const game of played) {
    ast += game.ast;
    reb += game.reb;
    pts += coalescePts(game.pts);
  }
  const wing = pts * 0.25;
  const sum = ast + reb + wing;
  if (sum < 1) return { guard: 1, wing: 0, big: 0 };
  return { guard: ast / sum, wing: wing / sum, big: reb / sum };
}

function roleOverlap(
  a: Record<PositionBucket, number>,
  b: Record<PositionBucket, number>
): number {
  return a.guard * b.guard + a.wing * b.wing + a.big * b.big;
}

function normalizedShares(weights: number[]): number[] {
  const sum = weights.reduce((total, value) => total + value, 0);
  if (sum <= 1e-9) return weights.map(() => (weights.length ? 1 / weights.length : 0));
  return weights.map((value) => value / sum);
}

function mixedShare(sameRole: number[], open: number[]): number[] {
  return sameRole.map(
    (same, index) => REDISTRIBUTION_SAME_ROLE * same + REDISTRIBUTION_OPEN * (open[index] ?? 0)
  );
}

function morePhrase(n: number, one: string, many: string, whole: boolean): string {
  const shown = whole ? Math.round(n) : Math.round(n * 10) / 10;
  const safe = shown <= 0 ? (whole ? 1 : 0.1) : shown;
  const label = safe === 1 ? one : many;
  const text = Number.isInteger(safe) ? String(safe) : safe.toFixed(1);
  return `${text} more ${label}`;
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function mentionParts(lifts: RedistributionLifts, relax: boolean): string[] {
  const cuts = relax ? RELAX_CUTS : SHOW_CUTS;
  const parts: string[] = [];
  if (lifts.minutes >= cuts.minutes) parts.push(morePhrase(lifts.minutes, "minute", "minutes", true));
  if (lifts.pts >= cuts.pts) parts.push(morePhrase(lifts.pts, "point", "points", true));
  if (lifts.reb >= cuts.reb) parts.push(morePhrase(lifts.reb, "rebound", "rebounds", false));
  if (lifts.ast >= cuts.ast) parts.push(morePhrase(lifts.ast, "assist", "assists", false));
  const mentionedPoints = parts.some((part) => part.endsWith("point") || part.endsWith("points"));
  if (!mentionedPoints && lifts.usage >= cuts.usage) {
    parts.push(morePhrase(lifts.usage, "shot", "shots", true));
  }
  return parts;
}

/** True when the lift is too small to put on the injury panel. */
export function countingLiftIsNegligible(lifts: RedistributionLifts): boolean {
  return mentionParts(lifts, false).length === 0;
}

/** Measured with/without line. Empty when the lift is negligible. */
export function plainCountingLiftLine(input: {
  beneficiaryName: string;
  absentName: string;
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  games: number;
}): string {
  const parts = mentionParts(
    { minutes: input.minutes, pts: input.pts, reb: input.reb, ast: input.ast, usage: 0 },
    false
  );
  if (!parts.length) return "";
  const name = playerLastName(input.beneficiaryName);
  const absent = playerLastName(input.absentName);
  const games = input.games === 1 ? "1 game" : `${input.games} games`;
  return `${name} is about ${joinAnd(parts)} up, over ${games} without ${absent}.`;
}

function redistributionSentence(input: {
  beneficiaryName: string;
  absentName: string;
  status: InjuryEntry["status"];
  parts: string[];
  missedGames: number;
  sampleGames: number;
  hasContrast: boolean;
}): string {
  const name = playerLastName(input.beneficiaryName);
  const absent = playerLastName(input.absentName);
  const about = joinAnd(input.parts);
  let sentence: string;
  if (input.missedGames === 0 || input.sampleGames === 0) {
    sentence = `${name} takes about ${about}. No games without ${absent} yet, so this is how their roles split the shots and minutes.`;
  } else if (!input.hasContrast) {
    sentence = `${name} takes about ${about}. No games with ${absent} to compare, so this is how their roles split the shots and minutes.`;
  } else if (input.missedGames < REDISTRIBUTION_FULL_SAMPLE) {
    const games = input.missedGames === 1 ? "1 game" : `${input.missedGames} games`;
    sentence = `${name} is about ${about} up. ${games} without ${absent} so far; the rest comes from how their roles overlap.`;
  } else {
    const games = input.sampleGames === 1 ? "1 game" : `${input.sampleGames} games`;
    sentence = `${name} is about ${about} up, over ${games} without ${absent}.`;
  }
  if (input.status === "Questionable") return `If ${absent} sits, ${sentence}`;
  return sentence;
}

type RedistributionMate = {
  playerId: string;
  playerName: string;
  position?: string;
  logs: PlayerGameLog[];
  out: boolean;
};

/**
 * Who absorbs an absence. Under 3 missed games the estimate is a usage and
 * minutes split by role overlap, blended toward the with/without sample as
 * the missed-game count grows. Three or more missed games are the sample.
 */
export function usageRedistributionForInjury(
  injury: InjuryEntry,
  input: {
    injuries: InjuryEntry[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIds: string[];
    nameByPlayer?: Map<string, string>;
    positionByPlayer?: Map<string, string>;
  }
): UsageRedistribution | null {
  if (injury.status !== "Out" && injury.status !== "Doubtful" && injury.status !== "Questionable") {
    return null;
  }
  const absentLogs = input.logsByPlayer.get(injury.playerId) ?? [];
  if (logsForModelRates(absentLogs).length < 3) return null;

  const ids = new Set<string>(input.teamPlayerIds);
  ids.add(injury.playerId);
  for (const row of input.injuries) {
    if (row.teamId === injury.teamId) ids.add(row.playerId);
  }

  const nameOf = (id: string, fallback: string) =>
    input.nameByPlayer?.get(id) ??
    input.injuries.find((row) => row.playerId === id)?.playerName ??
    fallback;

  const mates: RedistributionMate[] = [];
  for (const id of ids) {
    if (id === injury.playerId) continue;
    const logs = input.logsByPlayer.get(id) ?? [];
    if (!logs.length) continue;
    const out = input.injuries.some(
      (row) => row.playerId === id && row.teamId === injury.teamId && isOutOrDoubtful(row.status)
    );
    mates.push({
      playerId: id,
      playerName: nameOf(id, id),
      position: input.positionByPlayer?.get(id),
      logs,
      out,
    });
  }

  const rosterLogs = mates.map((mate) => mate.logs);
  const usageShare = teamUsageShare(absentLogs, rosterLogs, injury.teamId);
  const playedBeforeAbsence = absentLogs.filter((game) => game.minutes >= 1);
  const starter = qualifiesStarter(playedBeforeAbsence, projectedMinutes(playedBeforeAbsence));
  const otherHighUsageOut = mates.some((mate) => {
    if (!mate.out) return false;
    const others = mates.filter((row) => row.playerId !== mate.playerId).map((row) => row.logs);
    others.push(absentLogs);
    return teamUsageShare(mate.logs, others, injury.teamId) + 1e-9 >= HIGH_USAGE_SHARE;
  });

  const teamIds = [...ids];
  const missedGames = (() => {
    const teamGames = teamGamesForAbsent(absentLogs, input.logsByPlayer, teamIds);
    return teamGames.length
      ? consecutiveTeamGamesMissed(absentLogs, teamGames)
      : consecutiveMissedFromPlayerLog(absentLogs);
  })();

  const absentRole = roleWeights(input.positionByPlayer?.get(injury.playerId), absentLogs);
  const available = mates.filter((mate) => !mate.out && usualMinutes(mate.logs) >= REDISTRIBUTION_ROTATION_MIN);
  const absentMinutes = perGameAverage(absentLogs, (game) => game.minutes);
  const absentUsage = perGameAverage(absentLogs, usagePerGame);
  const absentPts = perGameAverage(absentLogs, (game) => coalescePts(game.pts));
  const absentReb = perGameAverage(absentLogs, (game) => game.reb);
  const absentAst = perGameAverage(absentLogs, (game) => game.ast);

  const prepared = available.map((mate) => {
    const overlap = roleOverlap(absentRole, roleWeights(mate.position, mate.logs));
    return {
      mate,
      overlap,
      minutes: Math.max(usualMinutes(mate.logs), 1),
      usage: Math.max(perGameAverage(mate.logs, usagePerGame), 0.4),
      reb: Math.max(perGameAverage(mate.logs, (game) => game.reb), 0.3),
      ast: Math.max(perGameAverage(mate.logs, (game) => game.ast), 0.2),
    };
  });

  const minuteSame = normalizedShares(prepared.map((row) => row.overlap * row.minutes));
  const minuteOpen = normalizedShares(prepared.map((row) => row.minutes));
  const minuteShare = mixedShare(minuteSame, minuteOpen);
  const usageSame = normalizedShares(prepared.map((row) => row.overlap * row.usage));
  const usageOpen = normalizedShares(prepared.map((row) => row.usage));
  const usageShareOfPool = mixedShare(usageSame, usageOpen);
  const rebSame = normalizedShares(prepared.map((row) => row.overlap * row.reb));
  const rebOpen = normalizedShares(prepared.map((row) => row.reb));
  const rebShare = mixedShare(rebSame, rebOpen);
  const astSame = normalizedShares(prepared.map((row) => row.overlap * row.ast));
  const astOpen = normalizedShares(prepared.map((row) => row.ast));
  const astShare = mixedShare(astSame, astOpen);

  const ranked: {
    row: RedistributionBeneficiary;
    rank: number;
    relaxLine: string;
  }[] = [];

  prepared.forEach((row, index) => {
    const without = withoutGamesForSingleAbsent(
      row.mate.logs,
      injury.playerId,
      input.logsByPlayer
    );
    const withGames = withGamesForSingleAbsent(row.mate.logs, injury.playerId, input.logsByPlayer);
    const hasContrast = without.length > 0 && withGames.length > 0;
    const sampleGames = without.length;
    const sampleN = Math.min(missedGames, sampleGames);
    const sampleWeight = hasContrast ? Math.min(1, sampleN / REDISTRIBUTION_FULL_SAMPLE) : 0;
    const baseline = withGames.length ? withGames : logsForModelRates(row.mate.logs);
    const observed: RedistributionLifts = hasContrast
      ? {
          minutes: meanStat(without, "minutes") - meanStat(baseline, "minutes"),
          pts: meanStat(without, "pts") - meanStat(baseline, "pts"),
          reb: meanStat(without, "reb") - meanStat(baseline, "reb"),
          ast: meanStat(without, "ast") - meanStat(baseline, "ast"),
          usage:
            without.reduce((sum, game) => sum + usagePerGame(game), 0) / without.length -
            baseline.reduce((sum, game) => sum + usagePerGame(game), 0) / baseline.length,
        }
      : { minutes: 0, pts: 0, reb: 0, ast: 0, usage: 0 };
    const prior: RedistributionLifts = {
      minutes: absentMinutes * REDISTRIBUTION_ABSORB * (minuteShare[index] ?? 0),
      pts: absentPts * REDISTRIBUTION_ABSORB * (usageShareOfPool[index] ?? 0),
      reb: absentReb * REDISTRIBUTION_ABSORB * (rebShare[index] ?? 0),
      ast: absentAst * REDISTRIBUTION_ABSORB * (astShare[index] ?? 0),
      usage: absentUsage * REDISTRIBUTION_ABSORB * (usageShareOfPool[index] ?? 0),
    };
    const cappedPrior: RedistributionLifts = {
      minutes: Math.min(PRIOR_CAPS.minutes, prior.minutes),
      pts: Math.min(PRIOR_CAPS.pts, prior.pts),
      reb: Math.min(PRIOR_CAPS.reb, prior.reb),
      ast: Math.min(PRIOR_CAPS.ast, prior.ast),
      usage: Math.min(PRIOR_CAPS.usage, prior.usage),
    };
    const blend = (key: keyof RedistributionLifts) =>
      sampleWeight * observed[key] + (1 - sampleWeight) * cappedPrior[key];
    const lifts: RedistributionLifts = {
      minutes: round1(Math.max(0, blend("minutes"))),
      pts: round1(Math.max(0, blend("pts"))),
      reb: round1(Math.max(0, blend("reb"))),
      ast: round1(Math.max(0, blend("ast"))),
      usage: round1(Math.max(0, blend("usage"))),
    };
    const rawRank =
      sampleWeight * observed.minutes +
      (1 - sampleWeight) * prior.minutes +
      sampleWeight * observed.pts +
      (1 - sampleWeight) * prior.pts +
      sampleWeight * observed.reb +
      (1 - sampleWeight) * prior.reb +
      sampleWeight * observed.ast +
      (1 - sampleWeight) * prior.ast;
    const parts = mentionParts(lifts, false);
    const relaxParts = mentionParts(lifts, true);
    const line = parts.length
      ? redistributionSentence({
          beneficiaryName: row.mate.playerName,
          absentName: injury.playerName,
          status: injury.status,
          parts,
          missedGames,
          sampleGames,
          hasContrast,
        })
      : "";
    const relaxLine = relaxParts.length
      ? redistributionSentence({
          beneficiaryName: row.mate.playerName,
          absentName: injury.playerName,
          status: injury.status,
          parts: relaxParts,
          missedGames,
          sampleGames,
          hasContrast,
        })
      : "";
    if (!line && !relaxLine) return;
    ranked.push({
      rank: rawRank,
      relaxLine,
      row: {
        playerId: row.mate.playerId,
        playerName: row.mate.playerName,
        minutesLift: lifts.minutes,
        usageLift: lifts.usage,
        ptsLift: lifts.pts,
        rebLift: lifts.reb,
        astLift: lifts.ast,
        sampleGames,
        sampleWeight: round1(sampleWeight),
        line,
      },
    });
  });

  ranked.sort((a, b) => b.rank - a.rank || b.row.ptsLift - a.row.ptsLift);
  const shown = ranked.filter((row) => row.row.line).slice(0, 3);
  const mustHave = starter && usageShare + 1e-9 >= HIGH_USAGE_SHARE && !otherHighUsageOut;
  let beneficiaries = shown.map((row) => row.row);
  if (mustHave && beneficiaries.length === 0) {
    const fallback = ranked.find((row) => row.relaxLine);
    if (fallback) {
      beneficiaries = [{ ...fallback.row, line: fallback.relaxLine }];
    }
  }

  const absentLabel = playerLastName(injury.playerName);
  const empty =
    mustHave && beneficiaries.length === 0
      ? {
          emptyLine: `No teammate is taking a clear share of ${absentLabel}'s minutes or shots.`,
          warning: `::warning::No beneficiary for ${injury.playerName} (${Math.round(usageShare * 100)}% usage starter, ${missedGames} missed games)`,
        }
      : { emptyLine: null, warning: null };

  return {
    missedGames,
    usageShare,
    starter,
    otherHighUsageOut,
    beneficiaries,
    emptyLine: empty.emptyLine,
    warning: empty.warning,
  };
}