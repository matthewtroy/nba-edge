import type { InjuryEntry, PickLeg, PlayerGameLog, PlayerProfile, SlateGame } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates, perMinuteRates, projectBaseline, projectedMinutes } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { historicalAbsorptionWeights } from "./minutes-forecast.js";
import type { PickLeg as PickLegType } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import {
  consecutiveMissedFromPlayerLog,
  consecutiveTeamGamesMissed,
  teamGamesForAbsent,
} from "./playbook/new-absence.js";
import { rawModelProbability } from "./model-prob-from-stats.js";
import type { PlaybookPlayId, PlaybookSituation } from "./playbook/types.js";
import {
  passesAbsenceRotationGate,
  qualifiesStarter,
} from "./starter-eligibility.js";
import { teammateReturnProbability } from "./role-risk.js";
import { ABSENCE_ANGLE_THRESHOLDS } from "./absence-angle-config.js";
import type { PlayerTrackingDay } from "./player-tracking-cache-types.js";

const T = ABSENCE_ANGLE_THRESHOLDS;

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
  reasonSnippet: string;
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

function teammateAbsentInGame(teammateLogs: PlayerGameLog[], gameId: string): boolean {
  const row = teammateLogs.find((g) => g.gameId === gameId);
  if (!row || row.minutes < 1) return true;
  const usual = usualMinutes(teammateLogs);
  if (usual < 1) return row.minutes < 10;
  return row.minutes < usual * T.minAbsentPlayShare;
}

function absentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  return teammateAbsentInGame(logs, gameId);
}

function withoutGamesForSingleAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForModelRates(beneficiaryLogs);
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  return played.filter((g) => absentInGame(absentLogs, g.gameId));
}

function withGamesForSingleAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForModelRates(beneficiaryLogs);
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  return played.filter((g) => !absentInGame(absentLogs, g.gameId));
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

function consistencyScore(without: PlayerGameLog[], withG: PlayerGameLog[], key: "reb" | "ast" | "pts"): number {
  if (without.length < 2) return 0.3;
  const vals = without.map((g) => g[key] / Math.max(g.minutes, 0.5));
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const var_ = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  const withMean =
    withG.length > 0
      ? withG.reduce((s, g) => s + g[key] / Math.max(g.minutes, 0.5), 0) / withG.length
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
}): VolumeLifts | null {
  const without = withoutGamesForSingleAbsent(input.beneficiaryLogs, input.absentId, input.logsByPlayer);
  const withG = withGamesForSingleAbsent(input.beneficiaryLogs, input.absentId, input.logsByPlayer);
  if (without.length < T.minWithoutGamesLow) return null;
  if (recentWeightedAvg(without, (g) => g.minutes) < T.minBeneficiaryMinutesWithout) return null;

  const tr = input.trackingRow ?? null;
  const trackingSource: VolumeLifts["trackingSource"] =
    tr?.source === "nba" ? "nba" : tr?.source === "espn" ? "espn" : "none";

  const potAst = tr?.potentialAst ?? 0;
  const rebChances = tr?.potentialReb ?? 0;

  return {
    min: liftDelta(without, withG),
    started: startedRate(without) - startedRate(withG),
    fga: perMinutePick(without, (g) => g.fga ?? 0) - perMinutePick(withG, (g) => g.fga ?? 0),
    fg3a: perMinutePick(without, (g) => g.fg3a ?? 0) - perMinutePick(withG, (g) => g.fg3a ?? 0),
    fta: perMinutePick(without, (g) => g.fta ?? 0) - perMinutePick(withG, (g) => g.fta ?? 0),
    usage: perMinutePick(without, usagePerMin) - perMinutePick(withG, usagePerMin),
    pts: perMinutePick(without, (g) => g.pts) - perMinutePick(withG, (g) => g.pts),
    reb: perMinutePick(without, (g) => g.reb) - perMinutePick(withG, (g) => g.reb),
    ast: perMinutePick(without, (g) => g.ast) - perMinutePick(withG, (g) => g.ast),
    threes: perMinutePick(without, (g) => g.threes ?? 0) - perMinutePick(withG, (g) => g.threes ?? 0),
    q1pts: q1Avg(without, "q1Pts") - q1Avg(withG, "q1Pts"),
    q1reb: q1Avg(without, "q1Reb") - q1Avg(withG, "q1Reb"),
    q1ast: q1Avg(without, "q1Ast") - q1Avg(withG, "q1Ast"),
    potAst: trackingSource === "nba" && potAst > 0 ? potAst * 0.02 : 0,
    rebChances: trackingSource === "nba" && rebChances > 0 ? rebChances * 0.02 : 0,
    trackingSource,
    withoutN: without.length,
    withN: withG.length,
    confidence: confidenceFromSample(without.length),
    consistency: (consistencyScore(without, withG, "reb") + consistencyScore(without, withG, "ast")) / 2,
    recency: Math.min(1, without.length / 6),
  };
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
  const promoted =
    lifts.started >= 0.45 - 1e-9 || lifts.min >= T.r1PromotedMin - 2;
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

  const weightByPlayer = new Map<string, number>();
  for (const inj of eligibleOuts) {
    const w = historicalAbsorptionWeights(
      inj.playerId,
      beneficiaries.map((p) => ({
        playerId: p.id,
        logs: input.gameLogsByPlayer.get(p.id) ?? p.gameLogs,
      })),
      input.gameLogsByPlayer
    );
    for (const [id, lift] of w) {
      weightByPlayer.set(id, (weightByPlayer.get(id) ?? 0) + lift);
    }
  }
  const weightSum = [...weightByPlayer.values()].reduce((s, v) => s + v, 0);
  if (weightSum > 0) {
    for (const [id, w] of weightByPlayer) weightByPlayer.set(id, w / weightSum);
  }

  for (const p of beneficiaries) {
    const cur = input.adjusted.get(p.id);
    const baseRates = input.rates.get(p.id);
    if (!cur || !baseRates || cur.minutes < 8) continue;

    const tmLogs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;

    let weightedWithoutMin = 0;
    let weightedRates: PerMinuteRates = { pts: 0, reb: 0, ast: 0, threes: 0 };
    let bestWithoutCount = 0;
    let weightSumSample = 0;
    const combinedWithout: PlayerGameLog[] = [];
    let primaryAbsentLabel = "";

    for (const inj of eligibleOuts) {
      const without = withoutGamesForSingleAbsent(tmLogs, inj.playerId, input.gameLogsByPlayer);
      if (without.length < T.minWithoutGamesLow) continue;
      const share = weightByPlayer.get(p.id) ?? 1 / Math.max(1, eligibleOuts.length);
      const dim = 1 / (1 + 0.35 * Math.max(0, eligibleOuts.length - 1));
      const wShare = share * dim;
      weightedWithoutMin += wShare * recentWeightedAvg(without, (g) => g.minutes);
      weightedRates.pts += wShare * perMinutePick(without, (g) => g.pts);
      weightedRates.reb += wShare * perMinutePick(without, (g) => g.reb);
      weightedRates.ast += wShare * perMinutePick(without, (g) => g.ast);
      weightedRates.threes += wShare * perMinutePick(without, (g) => g.threes ?? 0);
      weightSumSample += wShare;
      bestWithoutCount = Math.max(bestWithoutCount, without.length);
      primaryAbsentLabel = playerLastName(inj.playerName);
      for (const g of without) {
        if (!combinedWithout.some((x) => x.gameId === g.gameId)) combinedWithout.push(g);
      }
    }

    if (weightSumSample < 1e-6 || bestWithoutCount < T.minWithoutGamesLow) continue;
    const withoutMin = weightedWithoutMin / weightSumSample;
    const withoutAvgMin =
      combinedWithout.length > 0
        ? combinedWithout.reduce((s, g) => s + g.minutes, 0) / combinedWithout.length
        : withoutMin;
    if (withoutAvgMin < T.minBeneficiaryMinutesWithout) continue;

    const lifts = computeVolumeLifts({
      beneficiaryLogs: tmLogs,
      absentId: eligibleOuts[0]!.playerId,
      logsByPlayer: input.gameLogsByPlayer,
      rootDir: input.rootDir,
      slateDate: input.slateDate,
      playerId: p.id,
    });

    let blendW = withoutSampleBlendWeight(bestWithoutCount);
    if (promotionFromWithout(combinedWithout)) blendW = Math.min(0.88, blendW + 0.12);
    const seasonMin = cur.minutes;
    let newMin = seasonMin * (1 - blendW) + withoutMin * blendW;
    const promoted = promotionFromWithout(combinedWithout);
    if (promoted) {
      newMin = Math.max(newMin, Math.min(withoutMin, T.maxBeneficiaryMinutes), 27);
    }
    newMin = Math.min(T.maxBeneficiaryMinutes, Math.max(seasonMin, newMin));

    const seasonRates = baseRates;
    const withoutRates: PerMinuteRates = {
      pts: weightedRates.pts / weightSumSample,
      reb: weightedRates.reb / weightSumSample,
      ast: weightedRates.ast / weightSumSample,
      threes: weightedRates.threes / weightSumSample,
    };

    const preStats: ProjectedStats = { ...cur };
    const finalMin = Math.min(T.maxBeneficiaryMinutes, Math.max(seasonMin, newMin));
    const { projected, blendedRates, cappedLegs } = capBlendForMaxPp(
      preStats,
      seasonRates,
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
    const absentRebBig = eligibleOuts.some((inj) => {
      const al = input.gameLogsByPlayer.get(inj.playerId) ?? [];
      const ar = perMinuteRates(al);
      return (ar?.reb ?? 0) >= 0.11 && projectedMinutes(logsForModelRates(al)) >= T.minAbsentUsualMinutes;
    });
    if (promoted && absentRebBig && combinedWithout.length >= T.minWithoutGamesLow) {
      const withoutAvgReb =
        combinedWithout.reduce((s, g) => s + g.reb, 0) / combinedWithout.length;
      const withoutRebRate =
        combinedWithout.reduce((s, g) => s + g.reb, 0) /
        Math.max(1, combinedWithout.reduce((s, g) => s + g.minutes, 0));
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

    if (!moved) continue;

    input.adjusted.set(p.id, projected);
    input.rates.set(p.id, blendedRates);

    const volLine = lifts
      ? volumeFirstReason(lifts, primaryAbsentLabel || "Teammate")
      : `${primaryAbsentLabel} out: ${projected.minutes.toFixed(0)} min in ${bestWithoutCount} games`;
    const snippet = volLine;

    const arr = input.reasons.get(p.id) ?? [];
    if (!arr.includes(snippet)) arr.unshift(snippet);
    input.reasons.set(p.id, arr);

    meta.set(p.id, {
      absenceAdjusted: true,
      withoutSampleGames: bestWithoutCount,
      absentLabel: primaryAbsentLabel,
      reasonSnippet: snippet,
      preStats,
      engineScore: lifts ? engineStrengthScore(lifts) : undefined,
      volumeLine: volLine,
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
    if (!leg.reasons.some((r) => (typeof r === "string" ? r : r.text) === quoted)) {
      leg.reasons = [{ type: "injury" as const, text: quoted }, ...(leg.reasons ?? [])].slice(0, 5);
    }
    leg.reasonLine = quoted;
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

  function injuryPlayerId(inj: InjuryEntry): string {
    if (inj.playerId) return inj.playerId;
    const byName = input.picks.find(
      (p) => p.playerName.toLowerCase() === inj.playerName.toLowerCase()
    );
    return byName?.playerId ?? "";
  }

  for (const inj of outs) {
    const absentId = injuryPlayerId(inj);
    if (!absentId) continue;
    const teamName = teamNameForInjury(inj, input.picks, input.slate);
    if (!teamName) continue;
    const teamIds = [
      ...new Set(
        (picksByTeam.get(teamName) ?? [])
          .map((p) => p.playerId)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    if (!eligibleProjectionAbsent(inj, input.logsByPlayer, teamIds)) continue;
    const absentLogs = input.logsByPlayer.get(absentId) ?? [];
    if (!passesAbsenceRotationGate(absentLogs)) continue;
    if (usualMinutes(absentLogs) > 0 && usualMinutes(absentLogs) < T.minAbsentUsualMinutes) continue;
    const absentRates = perMinuteRates(absentLogs);
    const absentMins = projectedMinutes(logsForModelRates(absentLogs));

    for (const benId of teamIds) {
      if (benId === absentId) continue;
      const benLogs = input.logsByPlayer.get(benId) ?? [];
      if (!benLogs.length) continue;
      if (!passesAbsenceRotationGate(benLogs)) continue;
      const lifts = computeVolumeLifts({
        beneficiaryLogs: benLogs,
        absentId,
        logsByPlayer: input.logsByPlayer,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
        playerId: benId,
      });
      if (!lifts) continue;
      const plays = playsForLifts(lifts, {
        absentRebPerMin: absentRates?.reb,
        absentMins,
      });
      if (!plays.length) continue;
      const name = input.picks.find((p) => p.playerId === benId)?.playerName ?? benId;
      const last = playerLastName(inj.playerName);
      const headline = volumeFirstReason(lifts, last);
      const evidence = [headline];
      if (lifts.trackingSource === "espn") evidence.push("no tracking");
      if (lifts.trackingSource === "nba") evidence.push("nba tracking");
      const benPick = input.picks.find(
        (p) => p.playerId === benId && (!teamName || p.team === teamName)
      );
      const gameId = benPick?.gameId ?? inj.gameId;
      for (const play of plays) {
        out.push({
          play,
          team: teamName,
          gameId,
          headline: `${last} out → ${name} (${play})`,
          causePlayerIds: [absentId],
          beneficiaryPlayerIds: [benId],
          evidence,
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
  for (const inj of input.injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const teamIds = input.teamPlayerIdsByTeam.get(inj.teamId) ?? [];
    if (!eligibleProjectionAbsent(inj, input.logsByPlayer, teamIds)) continue;
    for (const benId of teamIds) {
      if (benId === inj.playerId) continue;
      const benLogs = input.logsByPlayer.get(benId) ?? [];
      const lifts = computeVolumeLifts({
        beneficiaryLogs: benLogs,
        absentId: inj.playerId,
        logsByPlayer: input.logsByPlayer,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
        playerId: benId,
      });
      if (!lifts) continue;
      const plays = playsForLifts(lifts);
      const name =
        input.picks.find((p) => p.playerId === benId)?.playerName ?? benId;
      rows.push({
        beneficiaryId: benId,
        beneficiaryName: name,
        absentIds: [inj.playerId],
        absentLabels: [playerLastName(inj.playerName)],
        lifts,
        plays,
        reasonLine: volumeFirstReason(lifts, playerLastName(inj.playerName)),
        strength: engineStrengthScore(lifts),
      });
    }
  }
  return rows.sort((a, b) => b.strength - a.strength);
}

export { outcomeStrong };