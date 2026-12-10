import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { formatAbsenceHeadlineParts } from "./absence-headline.js";
import {
  comparisonBaselineForAbsence,
  meanStat,
  withGamesForSingleAbsent,
  withoutGamesForSingleAbsent,
} from "./absence-angle-engine.js";

export const SPLIT_BENEFICIARY_MIN_SAMPLE = 3;
export const SPLIT_BENEFICIARY_REL_LIFT = 0.25;
export const SPLIT_BENEFICIARY_ABS = {
  minutes: 1.5,
  pts: 1.5,
  reb: 1.5,
  ast: 1.5,
  threes: 0.8,
} as const;

const ROTATION_MIN = 12;
const MAX_BENEFICIARIES = 4;
const MAX_STAT_SEGMENTS = 3;

type SplitStatKey = "minutes" | "pts" | "reb" | "ast" | "threes";

export type SplitBeneficiaryRow = {
  playerId: string;
  playerName: string;
  line: string;
  headlineLine: string;
  rankRelativeLift: number;
  sampleGames: number;
  legId?: string;
};

function relativeLift(withoutAvg: number, seasonAvg: number): number {
  if (seasonAvg > 0) return (withoutAvg - seasonAvg) / seasonAvg;
  return withoutAvg > 0 ? 1 : 0;
}

function statQualifies(
  stat: SplitStatKey,
  delta: number,
  withoutAvg: number,
  seasonAvg: number
): boolean {
  if (!(delta > 0)) return false;
  if (relativeLift(withoutAvg, seasonAvg) + 1e-12 < SPLIT_BENEFICIARY_REL_LIFT) return false;
  return delta + 1e-12 >= SPLIT_BENEFICIARY_ABS[stat];
}

function formatCompactStat(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatDeltaSegment(stat: SplitStatKey, delta: number): string {
  if (stat === "minutes") return `+${Math.round(delta)} min`;
  if (stat === "pts") return `+${Math.round(delta)} pts`;
  if (stat === "threes") {
    const v = Math.round(delta * 10) / 10;
    return `+${formatCompactStat(v)} 3pm`;
  }
  const v = Math.round(delta * 10) / 10;
  return `+${formatCompactStat(v)} ${stat}`;
}

function liftSegments(input: {
  deltas: Record<SplitStatKey, number>;
  withoutAvgs: Record<SplitStatKey, number>;
  seasonAvgs: Record<SplitStatKey, number>;
}): { segments: string[]; rankRelativeLift: number; rankingStat: SplitStatKey | null } {
  const ranked: { stat: SplitStatKey; rel: number; seg: string }[] = [];
  const stats: SplitStatKey[] = ["ast", "threes", "pts", "reb", "minutes"];
  for (const stat of stats) {
    const delta = input.deltas[stat];
    const withoutAvg = input.withoutAvgs[stat];
    const seasonAvg = input.seasonAvgs[stat];
    if (!statQualifies(stat, delta, withoutAvg, seasonAvg)) continue;
    ranked.push({
      stat,
      rel: relativeLift(withoutAvg, seasonAvg),
      seg: formatDeltaSegment(stat, delta),
    });
  }
  ranked.sort((a, b) => b.rel - a.rel || statOrder(b.stat) - statOrder(a.stat));
  const top = ranked[0];
  return {
    segments: ranked.slice(0, MAX_STAT_SEGMENTS).map((r) => r.seg),
    rankRelativeLift: top?.rel ?? 0,
    rankingStat: top?.stat ?? null,
  };
}

function statOrder(stat: SplitStatKey): number {
  const order: SplitStatKey[] = ["ast", "threes", "pts", "reb", "minutes"];
  return order.indexOf(stat);
}

function gamesTag(games: number): string {
  return games === 1 ? "(1 game)" : `(${games} games)`;
}

function headlineForRankingStat(input: {
  injury: InjuryEntry;
  mateName: string;
  without: PlayerGameLog[];
  baseline: PlayerGameLog[];
  rankingStat: SplitStatKey;
}): string {
  let stat = input.rankingStat;
  if (stat === "minutes") {
    for (const fallback of ["ast", "pts", "reb", "threes"] as const) {
      if (meanStat(input.without, fallback) > meanStat(input.baseline, fallback) + 1e-9) {
        stat = fallback;
        break;
      }
    }
  }
  const field = stat === "threes" ? "threes" : stat;
  const label = stat === "threes" ? "3pm" : stat;
  return formatAbsenceHeadlineParts({
    absentLast: playerLastName(input.injury.playerName),
    beneficiaryLast: playerLastName(input.mateName),
    avg: meanStat(input.without, field),
    label,
    mins: meanStat(input.without, "minutes"),
    season: meanStat(input.baseline, field),
    games: input.without.length,
  });
}

function buildLineForMate(input: {
  injury: InjuryEntry;
  mateId: string;
  mateName: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIds: string[];
}): Omit<SplitBeneficiaryRow, "legId"> | null {
  const mateLogs = input.logsByPlayer.get(input.mateId) ?? [];
  if (usualMinutes(mateLogs) < ROTATION_MIN) return null;

  const without = withoutGamesForSingleAbsent(mateLogs, input.injury.playerId, input.logsByPlayer);
  const withG = withGamesForSingleAbsent(mateLogs, input.injury.playerId, input.logsByPlayer);
  if (!without.length) return null;

  const absentLogs = input.logsByPlayer.get(input.injury.playerId) ?? [];
  const baseline = comparisonBaselineForAbsence(
    mateLogs,
    withG,
    absentLogs,
    input.logsByPlayer,
    input.teamPlayerIds
  );
  if (!baseline.length) return null;

  const withoutAvgs = {
    minutes: meanStat(without, "minutes"),
    pts: meanStat(without, "pts"),
    reb: meanStat(without, "reb"),
    ast: meanStat(without, "ast"),
    threes: meanStat(without, "threes"),
  };
  const seasonAvgs = {
    minutes: meanStat(baseline, "minutes"),
    pts: meanStat(baseline, "pts"),
    reb: meanStat(baseline, "reb"),
    ast: meanStat(baseline, "ast"),
    threes: meanStat(baseline, "threes"),
  };
  const deltas = {
    minutes: withoutAvgs.minutes - seasonAvgs.minutes,
    pts: withoutAvgs.pts - seasonAvgs.pts,
    reb: withoutAvgs.reb - seasonAvgs.reb,
    ast: withoutAvgs.ast - seasonAvgs.ast,
    threes: withoutAvgs.threes - seasonAvgs.threes,
  };

  const { segments, rankRelativeLift, rankingStat } = liftSegments({ deltas, withoutAvgs, seasonAvgs });
  if (!segments.length || !rankingStat) return null;

  const headlineLine = headlineForRankingStat({
    injury: input.injury,
    mateName: input.mateName,
    without,
    baseline,
    rankingStat,
  });

  return {
    playerId: input.mateId,
    playerName: input.mateName,
    line: `${playerLastName(input.mateName)}: ${segments.join(", ")} ${gamesTag(without.length)}`,
    headlineLine,
    rankRelativeLift,
    sampleGames: without.length,
  };
}

function usualMinutes(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  return played.reduce((s, g) => s + g.minutes, 0) / played.length;
}

export function buildSplitBeneficiaryRowsForInjury(
  injury: InjuryEntry,
  input: {
    injuries: InjuryEntry[];
    picks: PickLeg[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIds: string[];
    nameByPlayer?: Map<string, string>;
    max?: number;
  }
): SplitBeneficiaryRow[] {
  if (
    injury.status !== "Out" &&
    injury.status !== "Doubtful" &&
    injury.status !== "Questionable"
  ) {
    return [];
  }

  const ids = new Set<string>(input.teamPlayerIds);
  ids.add(injury.playerId);
  for (const row of input.injuries) {
    if (row.teamId === injury.teamId) ids.add(row.playerId);
  }

  const nameOf = (id: string) =>
    input.nameByPlayer?.get(id) ??
    input.injuries.find((row) => row.playerId === id)?.playerName ??
    input.picks.find((p) => p.playerId === id)?.playerName ??
    id;

  const raw: Omit<SplitBeneficiaryRow, "legId">[] = [];
  for (const mateId of ids) {
    if (mateId === injury.playerId) continue;
    const out = input.injuries.some(
      (row) => row.playerId === mateId && row.teamId === injury.teamId && isOutOrDoubtful(row.status)
    );
    if (out) continue;
    const row = buildLineForMate({
      injury,
      mateId,
      mateName: nameOf(mateId),
      logsByPlayer: input.logsByPlayer,
      teamPlayerIds: [...ids],
    });
    if (row) raw.push(row);
  }

  const fullSample = raw.filter((r) => r.sampleGames >= SPLIT_BENEFICIARY_MIN_SAMPLE);
  const pool = fullSample.length ? fullSample : raw.filter((r) => r.sampleGames >= 1);
  pool.sort((a, b) => b.rankRelativeLift - a.rankRelativeLift || b.sampleGames - a.sampleGames);

  const max = input.max ?? MAX_BENEFICIARIES;
  return pool.slice(0, max).map((row) => {
    const legId = input.picks.find((p) => p.playerId === row.playerId)?.id;
    return { ...row, legId };
  });
}