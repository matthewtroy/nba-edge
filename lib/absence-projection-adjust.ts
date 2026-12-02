import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates, perMinuteRates, projectBaseline } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { historicalAbsorptionWeights } from "./minutes-forecast.js";
import type { PickLeg } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import {
  consecutiveMissedFromPlayerLog,
  consecutiveTeamGamesMissed,
  teamGamesForAbsent,
} from "./playbook/new-absence.js";
import { rawModelProbability } from "./model-prob-from-stats.js";

const MAX_BENEFICIARY_MINUTES = 40;
const MIN_WITHOUT_GAMES = 2;
const MIN_ABSENT_USUAL_MINUTES = 15;
const MIN_WITHOUT_BENEFICIARY_MINUTES = 18;
const MAX_ABSENCE_PP = 0.25;
const LONG_TERM_MISSED = 3;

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
  return row.minutes < usual * 0.5;
}

function absentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  return teammateAbsentInGame(logs, gameId);
}

function positionGroup(pos: string): string {
  const p = (pos ?? "").toUpperCase();
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  if (p.includes("G")) return "guard";
  return "wing";
}

function withoutSampleBlendWeight(n: number): number {
  if (n < 2) return 0.25;
  if (n === 2) return 0.35;
  if (n === 3) return 0.55;
  if (n === 4) return 0.7;
  return 0.85;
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

function perMinuteStat(games: PlayerGameLog[], key: "pts" | "reb" | "ast" | "threes"): number {
  const mins = games.reduce((s, g) => s + Math.max(g.minutes, 0.5), 0);
  if (mins < 1) return 0;
  return games.reduce((s, g) => s + g[key], 0) / mins;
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

function promotionFromWithout(without: PlayerGameLog[]): boolean {
  if (without.length < 2) return false;
  const recent = [...without].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
  const avgMin = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  const started = recent.filter(
    (g) => g.started === true || (g.started !== false && g.minutes >= 20)
  ).length;
  return started >= 2 || avgMin >= 28;
}

function eligibleProjectionAbsent(
  inj: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): boolean {
  const logs = logsByPlayer.get(inj.playerId) ?? [];
  const usual = usualMinutes(logs);
  if (usual > 0 && usual < MIN_ABSENT_USUAL_MINUTES) return false;
  const teamGames = teamGamesForAbsent(logs, logsByPlayer, teamPlayerIds);
  const missed = teamGames.length
    ? consecutiveTeamGamesMissed(logs, teamGames)
    : consecutiveMissedFromPlayerLog(logs);
  if (missed >= LONG_TERM_MISSED) return false;
  return true;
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
    if (maxPp <= MAX_ABSENCE_PP + 1e-9) {
      return { projected, blendedRates, cappedLegs };
    }
    if (w <= 0.05) {
      for (const { market, line } of PROBE_LINES) {
        const pre = rawModelProbability(market, line, preStats, logs);
        const post = rawModelProbability(market, line, projected, logs);
        if (pre != null && post != null && Math.abs(post - pre) > MAX_ABSENCE_PP) {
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

    for (const inj of eligibleOuts) {
      const without = withoutGamesForSingleAbsent(
        tmLogs,
        inj.playerId,
        input.gameLogsByPlayer
      );
      if (without.length < MIN_WITHOUT_GAMES) continue;
      const lift = weightByPlayer.get(p.id) ?? 0;
      const share =
        lift > 0
          ? lift
          : 1 /
            Math.max(
              1,
              beneficiaries.filter(
                (b) => positionGroup(b.position) === positionGroup(p.position)
              ).length
            );
      const wPts = perMinuteStat(without, "pts");
      const wReb = perMinuteStat(without, "reb");
      const wAst = perMinuteStat(without, "ast");
      const wThrees = perMinuteStat(without, "threes");
      const wMin = recentWeightedAvg(without, (g) => g.minutes);
      weightedWithoutMin += share * wMin;
      weightedRates.pts += share * wPts;
      weightedRates.reb += share * wReb;
      weightedRates.ast += share * wAst;
      weightedRates.threes += share * wThrees;
      weightSumSample += share;
      bestWithoutCount = Math.max(bestWithoutCount, without.length);
      for (const g of without) {
        if (!combinedWithout.some((x) => x.gameId === g.gameId)) combinedWithout.push(g);
      }
    }

    if (weightSumSample < 1e-6 || bestWithoutCount < MIN_WITHOUT_GAMES) continue;
    const withoutMin = weightedWithoutMin / weightSumSample;
    const withoutAvgMin =
      combinedWithout.length > 0
        ? combinedWithout.reduce((s, g) => s + g.minutes, 0) / combinedWithout.length
        : withoutMin;
    if (withoutAvgMin < MIN_WITHOUT_BENEFICIARY_MINUTES) continue;

    const blendW = withoutSampleBlendWeight(bestWithoutCount);

    const seasonMin = cur.minutes;
    let newMin = seasonMin * (1 - blendW) + withoutMin * blendW;
    const promoted = promotionFromWithout(combinedWithout);
    if (promoted) {
      newMin = Math.max(newMin, Math.min(withoutMin, MAX_BENEFICIARY_MINUTES));
    }

    const roleShare =
      weightByPlayer.get(p.id) ??
      (1 /
        Math.max(
          1,
          beneficiaries.filter(
            (b) => positionGroup(b.position) === positionGroup(p.position)
          ).length
        ));
    const multiCap = MAX_BENEFICIARY_MINUTES;
    if (!promoted) {
      const capLift = Math.min(
        multiCap,
        seasonMin + (newMin - seasonMin) * (0.5 + 0.5 * roleShare)
      );
      newMin = Math.min(multiCap, Math.max(seasonMin, capLift));
    } else {
      newMin = Math.min(multiCap, Math.max(seasonMin, newMin));
    }

    const seasonRates = baseRates;
    const withoutRates: PerMinuteRates = {
      pts: weightedRates.pts / weightSumSample,
      reb: weightedRates.reb / weightSumSample,
      ast: weightedRates.ast / weightSumSample,
      threes: weightedRates.threes / weightSumSample,
    };

    const preStats: ProjectedStats = { ...cur };
    const finalMin = Math.min(multiCap, Math.max(seasonMin, newMin));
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
      for (const line of cappedLegs) console.log(`absence-projection: capped ${line}`);
    }
    projected.minutes = finalMin;

    const moved =
      Math.abs(projected.minutes - preStats.minutes) >= 0.75 ||
      Math.abs(projected.reb - preStats.reb) >= 0.4 ||
      Math.abs(projected.pts - preStats.pts) >= 0.5 ||
      Math.abs(projected.ast - preStats.ast) >= 0.4;

    if (!moved) continue;

    input.adjusted.set(p.id, projected);
    input.rates.set(p.id, blendedRates);

    const primary = eligibleOuts[0]!;
    const last = playerLastName(primary.playerName) || "Teammate";
    const statForSnippet =
      projected.reb - preStats.reb >= projected.pts - preStats.pts &&
      projected.reb - preStats.reb >= projected.ast - preStats.ast
        ? ("reb" as const)
        : projected.ast - preStats.ast >= projected.pts - preStats.pts
          ? ("ast" as const)
          : ("pts" as const);
    const statVal = projected[statForSnippet];
    const snippet = `${last} out: ${projected.minutes.toFixed(0)} min, ${statVal.toFixed(1)} ${statForSnippet} in ${bestWithoutCount} games`;

    const arr = input.reasons.get(p.id) ?? [];
    if (!arr.includes(snippet)) arr.unshift(snippet);
    input.reasons.set(p.id, arr);

    meta.set(p.id, {
      absenceAdjusted: true,
      withoutSampleGames: bestWithoutCount,
      absentLabel: last,
      reasonSnippet: snippet,
      preStats,
    });
  }

  return meta;
}

export function enrichAbsencePlaybookReasons(
  picks: PickLeg[],
  metaByPlayer: Map<string, AbsenceProjectionPlayerMeta>
): void {
  for (const leg of picks) {
    const playTag = leg.tags.find((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (!playTag) continue;
    const play = playTag.slice(PLAYBOOK_TAG_PREFIX.length);
    if (play !== "R1" && play !== "R2" && play !== "R3" && play !== "R4") continue;
    const m = metaByPlayer.get(leg.playerId);
    if (!m?.reasonSnippet) continue;
    const quoted = `"${m.reasonSnippet}"`;
    if (!leg.reasons.some((r) => (typeof r === "string" ? r : r.text) === quoted)) {
      leg.reasons = [{ type: "injury" as const, text: quoted }, ...(leg.reasons ?? [])].slice(0, 5);
    }
    if (leg.reasonLine && !leg.reasonLine.includes(m.reasonSnippet)) {
      leg.reasonLine = `${leg.reasonLine} · ${m.reasonSnippet}`;
    } else if (!leg.reasonLine?.trim()) {
      leg.reasonLine = m.reasonSnippet;
    }
  }
}