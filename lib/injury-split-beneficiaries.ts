import type { InjuryEntry, Market, PickLeg, PlayerGameLog } from "./types.js";
import { logsForAbsenceSplits, logsForModelRates } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import {
  formatAbsenceHeadlineParts,
  formatAbsenceRoleChangeHeadline,
} from "./absence-headline.js";
import {
  comparisonBaselineForAbsence,
  meanStat,
  withGamesForSingleAbsent,
  withoutGamesForSingleAbsent,
} from "./absence-angle-engine.js";
import { passesAbsenceRotationGate } from "./starter-eligibility.js";
import { ABSENCE_ANGLE_THRESHOLDS as T } from "./absence-angle-config.js";
import { qualifiesDisplayAbsenceReason } from "./leg-reason-quality.js";

export const SPLIT_BENEFICIARY_MIN_SAMPLE = 3;
export const SPLIT_BENEFICIARY_REL_LIFT = 0.25;
export const SPLIT_BENEFICIARY_ABS = {
  minutes: 1.5,
  pts: 1.5,
  reb: 1.5,
  ast: 1.5,
  threes: 0.8,
} as const;

/** With-baseline games under this minutes floor are DNPs for split contrast. */
export const WITH_BASELINE_MIN_MINUTES = 10;
/** Need this many meaningful with-games before claiming a % boost. */
export const WITH_BASELINE_MIN_GAMES = 3;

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
  /** Absentee id(s) behind this row (combined when multi). */
  absentIds?: string[];
  roleChange?: boolean;
};

export type SharedBeneficiaryEvidence = {
  beneficiaryId: string;
  beneficiaryName: string;
  absentIds: string[];
  absentLabel: string;
  without: PlayerGameLog[];
  withBaseline: PlayerGameLog[];
  roleChange: boolean;
  sampleGames: number;
  compactLine: string;
  headlineLine: string;
  rankingStat: SplitStatKey;
  rankRelativeLift: number;
  markets: Array<"pts" | "reb" | "ast" | "3pm" | "minutes">;
};

export type BeneficiaryReasonMismatch = {
  injuryPlayerId: string;
  injuryPlayerName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  tabLine: string;
  pricedLegIds: string[];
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

function usualMinutes(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  return played.reduce((s, g) => s + g.minutes, 0) / played.length;
}

/** With-sample rows that count toward a lift baseline (≥10 min). */
export function meaningfulWithGames(games: PlayerGameLog[]): PlayerGameLog[] {
  return games.filter((g) => g.minutes + 1e-9 >= WITH_BASELINE_MIN_MINUTES);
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

/**
 * Rotation teammates out together: season usual ≥15 or passes absence rotation gate.
 * Includes fringe rotation (e.g. Jakucionis) that Injuries tab still pairs with stars.
 */
export function rotationTeammateOuts(input: {
  injuries: InjuryEntry[];
  teamId: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): InjuryEntry[] {
  const outs = input.injuries.filter(
    (row) => row.teamId === input.teamId && isOutOrDoubtful(row.status)
  );
  const scored: { inj: InjuryEntry; usual: number }[] = [];
  for (const inj of outs) {
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const usual = usualMinutes(logs);
    const ctx = {
      teamId: input.teamId,
      teammateLogs: teammateLogsFor(inj.playerId, input.teamId, input.logsByPlayer),
    };
    if (passesAbsenceRotationGate(logs, ctx) || usual + 1e-9 >= T.minAbsentUsualMinutes) {
      scored.push({ inj, usual });
    }
  }
  scored.sort((a, b) => b.usual - a.usual);
  return scored.map((s) => s.inj);
}

function absentStatusInGame(
  teammateLogs: PlayerGameLog[],
  gameId: string
): "played" | "absent" | "unknown" {
  const row = logsForAbsenceSplits(teammateLogs).find((g) => g.gameId === gameId);
  if (!row) return "unknown";
  if (row.minutes < 1) return "absent";
  const usual = usualMinutes(teammateLogs);
  if (usual < 1) return row.minutes < 10 ? "absent" : "played";
  return row.minutes < usual * T.minAbsentPlayShare ? "absent" : "played";
}

/** Games where any listed absentee was out (combined multi-out sample). */
export function withoutGamesAnyAbsent(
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

/** Games where every listed absentee played (combined with-sample). */
export function withGamesAllPresent(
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

export function combinedAbsentLabel(names: string[]): string {
  const lasts = names.map((n) => playerLastName(n)).filter(Boolean);
  return lasts.join("/");
}

function avgsFrom(games: PlayerGameLog[]): Record<SplitStatKey, number> {
  return {
    minutes: meanStat(games, "minutes"),
    pts: meanStat(games, "pts"),
    reb: meanStat(games, "reb"),
    ast: meanStat(games, "ast"),
    threes: meanStat(games, "threes"),
  };
}

function rankingStatForHeadline(
  rankingStat: SplitStatKey,
  without: PlayerGameLog[],
  baseline: PlayerGameLog[]
): SplitStatKey {
  if (rankingStat !== "minutes") return rankingStat;
  for (const fallback of ["ast", "pts", "reb", "threes"] as const) {
    if (meanStat(without, fallback) > meanStat(baseline, fallback) + 1e-9) return fallback;
  }
  return rankingStat;
}

function marketsFromSegments(
  rankingStat: SplitStatKey,
  segments: string[]
): SharedBeneficiaryEvidence["markets"] {
  const out: SharedBeneficiaryEvidence["markets"] = [];
  const push = (m: SharedBeneficiaryEvidence["markets"][number]) => {
    if (!out.includes(m)) out.push(m);
  };
  if (rankingStat === "threes") push("3pm");
  else if (rankingStat === "minutes") push("minutes");
  else push(rankingStat);
  for (const seg of segments) {
    if (/\bast\b/i.test(seg)) push("ast");
    if (/\bpts\b/i.test(seg)) push("pts");
    if (/\breb\b/i.test(seg)) push("reb");
    if (/\b3pm\b/i.test(seg)) push("3pm");
    if (/\bmin\b/i.test(seg)) push("minutes");
  }
  return out;
}

function evidenceFromSplit(input: {
  mateId: string;
  mateName: string;
  absentInjuries: InjuryEntry[];
  without: PlayerGameLog[];
  withRaw: PlayerGameLog[];
  teamPlayerIds: string[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): SharedBeneficiaryEvidence | null {
  if (!input.without.length || !input.absentInjuries.length) return null;
  const withBaseline = meaningfulWithGames(input.withRaw);
  const roleChange = withBaseline.length < WITH_BASELINE_MIN_GAMES;
  const primary = input.absentInjuries[0]!;
  const absentLogs = input.logsByPlayer.get(primary.playerId) ?? [];
  const baseline = roleChange
    ? []
    : withBaseline.length >= WITH_BASELINE_MIN_GAMES
      ? withBaseline
      : comparisonBaselineForAbsence(
          input.logsByPlayer.get(input.mateId) ?? [],
          input.withRaw,
          absentLogs,
          input.logsByPlayer,
          input.teamPlayerIds
        );
  const compare = roleChange ? [] : baseline.length ? baseline : withBaseline;
  if (!roleChange && !compare.length) return null;

  const absentLabel = combinedAbsentLabel(input.absentInjuries.map((i) => i.playerName));
  const plural = input.absentInjuries.length > 1;
  const benLast = playerLastName(input.mateName);

  if (roleChange) {
    const withoutAvgs = avgsFrom(input.without);
    return {
      beneficiaryId: input.mateId,
      beneficiaryName: input.mateName,
      absentIds: input.absentInjuries.map((i) => i.playerId),
      absentLabel,
      without: input.without,
      withBaseline,
      roleChange: true,
      sampleGames: input.without.length,
      compactLine: `${benLast}: role change ${gamesTag(input.without.length)}`,
      headlineLine: formatAbsenceRoleChangeHeadline({
        absentLast: absentLabel,
        beneficiaryLast: benLast,
      }),
      rankingStat: "minutes",
      rankRelativeLift: 0,
      markets: ["minutes"],
    };
  }

  const withoutAvgs = avgsFrom(input.without);
  const seasonAvgs = avgsFrom(compare);
  const deltas = {
    minutes: withoutAvgs.minutes - seasonAvgs.minutes,
    pts: withoutAvgs.pts - seasonAvgs.pts,
    reb: withoutAvgs.reb - seasonAvgs.reb,
    ast: withoutAvgs.ast - seasonAvgs.ast,
    threes: withoutAvgs.threes - seasonAvgs.threes,
  };
  const { segments, rankRelativeLift, rankingStat } = liftSegments({
    deltas,
    withoutAvgs,
    seasonAvgs,
  });
  if (!segments.length || !rankingStat) return null;

  const headlineStat = rankingStatForHeadline(rankingStat, input.without, compare);
  const field = headlineStat === "threes" ? "threes" : headlineStat;
  const label = headlineStat === "threes" ? "3pm" : headlineStat;
  const headlineLine = formatAbsenceHeadlineParts({
    absentLast: absentLabel,
    beneficiaryLast: benLast,
    avg: meanStat(input.without, field === "minutes" ? "pts" : field),
    label: field === "minutes" ? "pts" : label,
    mins: meanStat(input.without, "minutes"),
    season: meanStat(compare, field === "minutes" ? "pts" : field),
    games: input.without.length,
    pluralAbsent: plural,
  });

  return {
    beneficiaryId: input.mateId,
    beneficiaryName: input.mateName,
    absentIds: input.absentInjuries.map((i) => i.playerId),
    absentLabel,
    without: input.without,
    withBaseline,
    roleChange: false,
    sampleGames: input.without.length,
    compactLine: `${benLast}: ${segments.join(", ")} ${gamesTag(input.without.length)}`,
    headlineLine,
    rankingStat,
    rankRelativeLift,
    markets: marketsFromSegments(rankingStat, segments),
  };
}

function singleAbsentEvidence(input: {
  injury: InjuryEntry;
  mateId: string;
  mateName: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIds: string[];
}): SharedBeneficiaryEvidence | null {
  const mateLogs = input.logsByPlayer.get(input.mateId) ?? [];
  if (usualMinutes(mateLogs) < ROTATION_MIN) return null;
  const without = withoutGamesForSingleAbsent(
    mateLogs,
    input.injury.playerId,
    input.logsByPlayer
  );
  const withRaw = withGamesForSingleAbsent(
    mateLogs,
    input.injury.playerId,
    input.logsByPlayer
  );
  if (!without.length) return null;
  return evidenceFromSplit({
    mateId: input.mateId,
    mateName: input.mateName,
    absentInjuries: [input.injury],
    without,
    withRaw,
    teamPlayerIds: input.teamPlayerIds,
    logsByPlayer: input.logsByPlayer,
  });
}

function combinedAbsentEvidence(input: {
  outs: InjuryEntry[];
  mateId: string;
  mateName: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIds: string[];
}): SharedBeneficiaryEvidence | null {
  if (input.outs.length < 2) return null;
  const mateLogs = input.logsByPlayer.get(input.mateId) ?? [];
  if (usualMinutes(mateLogs) < ROTATION_MIN) return null;
  const ids = input.outs.map((o) => o.playerId);
  const without = withoutGamesAnyAbsent(mateLogs, ids, input.logsByPlayer);
  const withRaw = withGamesAllPresent(mateLogs, ids, input.logsByPlayer);
  if (without.length < SPLIT_BENEFICIARY_MIN_SAMPLE) return null;
  return evidenceFromSplit({
    mateId: input.mateId,
    mateName: input.mateName,
    absentInjuries: input.outs,
    without,
    withRaw,
    teamPlayerIds: input.teamPlayerIds,
    logsByPlayer: input.logsByPlayer,
  });
}

function singleHasEnoughSample(ev: SharedBeneficiaryEvidence | null): boolean {
  if (!ev || ev.roleChange) return false;
  return (
    ev.sampleGames >= SPLIT_BENEFICIARY_MIN_SAMPLE &&
    ev.withBaseline.length >= WITH_BASELINE_MIN_GAMES
  );
}

/**
 * Shared SoT: beneficiaries for a team’s current outs.
 * Prefers a single absentee when that split has enough sample; otherwise combined
 * any-out sample across rotation teammates (Kuzma/Turner/Jakucionis …).
 */
export function buildSharedBeneficiariesForTeam(input: {
  injuries: InjuryEntry[];
  teamId: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIds: string[];
  nameByPlayer?: Map<string, string>;
  picks?: PickLeg[];
  max?: number;
}): SharedBeneficiaryEvidence[] {
  const rotationOuts = rotationTeammateOuts({
    injuries: input.injuries,
    teamId: input.teamId,
    logsByPlayer: input.logsByPlayer,
  });
  if (!rotationOuts.length) return [];

  const ids = new Set<string>(input.teamPlayerIds);
  for (const row of input.injuries) {
    if (row.teamId === input.teamId) ids.add(row.playerId);
  }
  const outIds = new Set(rotationOuts.map((o) => o.playerId));
  const nameOf = (id: string) =>
    input.nameByPlayer?.get(id) ??
    input.injuries.find((row) => row.playerId === id)?.playerName ??
    input.picks?.find((p) => p.playerId === id)?.playerName ??
    id;

  const byBen = new Map<string, SharedBeneficiaryEvidence>();

  for (const mateId of ids) {
    if (outIds.has(mateId)) continue;
    const mateName = nameOf(mateId);

    const singles: SharedBeneficiaryEvidence[] = [];
    for (const inj of rotationOuts) {
      const ev = singleAbsentEvidence({
        injury: inj,
        mateId,
        mateName,
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: [...ids],
      });
      if (ev && !ev.roleChange) singles.push(ev);
    }
    const bestSingle = singles
      .filter((s) => singleHasEnoughSample(s))
      .sort((a, b) => b.rankRelativeLift - a.rankRelativeLift || b.sampleGames - a.sampleGames)[0];

    let chosen: SharedBeneficiaryEvidence | null = null;
    // Several rotation outs → prefer combined any-out sample when it clears min games.
    if (rotationOuts.length >= 2) {
      const combined = combinedAbsentEvidence({
        outs: rotationOuts,
        mateId,
        mateName,
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: [...ids],
      });
      if (combined && (!combined.roleChange || !bestSingle)) {
        chosen = combined;
      }
    }
    // Combined missing or role-change only: use a full single sample when available.
    if (!chosen || (chosen.roleChange && bestSingle)) {
      chosen = bestSingle ?? chosen;
    }
    if (!chosen) {
      // Fall back to best thin single (Injuries tab still shows 1–2 game samples).
      chosen = singles.sort(
        (a, b) => b.rankRelativeLift - a.rankRelativeLift || b.sampleGames - a.sampleGames
      )[0] ?? null;
    }
    if (!chosen) {
      for (const inj of rotationOuts) {
        const ev = singleAbsentEvidence({
          injury: inj,
          mateId,
          mateName,
          logsByPlayer: input.logsByPlayer,
          teamPlayerIds: [...ids],
        });
        if (ev) {
          chosen = ev;
          break;
        }
      }
    }
    if (chosen) byBen.set(mateId, chosen);
  }

  const pool = [...byBen.values()];
  const full = pool.filter(
    (r) => !r.roleChange && r.sampleGames >= SPLIT_BENEFICIARY_MIN_SAMPLE
  );
  const ranked = (full.length ? full : pool.filter((r) => r.sampleGames >= 1)).sort(
    (a, b) => b.rankRelativeLift - a.rankRelativeLift || b.sampleGames - a.sampleGames
  );
  return ranked.slice(0, input.max ?? MAX_BENEFICIARIES);
}

/**
 * Injuries-tab rows for one injury — same evidence as picks (combined label when used).
 */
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

  const shared = buildSharedBeneficiariesForTeam({
    injuries: input.injuries,
    teamId: injury.teamId,
    logsByPlayer: input.logsByPlayer,
    teamPlayerIds: input.teamPlayerIds,
    nameByPlayer: input.nameByPlayer,
    picks: input.picks,
    max: 12,
  });

  const rows: SplitBeneficiaryRow[] = [];
  for (const ev of shared) {
    if (!ev.absentIds.includes(injury.playerId)) continue;
    rows.push({
      playerId: ev.beneficiaryId,
      playerName: ev.beneficiaryName,
      line: ev.compactLine,
      headlineLine: ev.headlineLine,
      rankRelativeLift: ev.rankRelativeLift,
      sampleGames: ev.sampleGames,
      absentIds: ev.absentIds,
      roleChange: ev.roleChange,
      legId: input.picks.find((p) => p.playerId === ev.beneficiaryId)?.id,
    });
  }

  // If shared team pass omitted this injury (e.g. only Questionable fringe), fall back per-injury.
  if (!rows.length) {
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
    for (const mateId of ids) {
      if (mateId === injury.playerId) continue;
      const out = input.injuries.some(
        (row) =>
          row.playerId === mateId &&
          row.teamId === injury.teamId &&
          isOutOrDoubtful(row.status)
      );
      if (out) continue;
      const ev = singleAbsentEvidence({
        injury,
        mateId,
        mateName: nameOf(mateId),
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: [...ids],
      });
      if (!ev) continue;
      rows.push({
        playerId: ev.beneficiaryId,
        playerName: ev.beneficiaryName,
        line: ev.compactLine,
        headlineLine: ev.headlineLine,
        rankRelativeLift: ev.rankRelativeLift,
        sampleGames: ev.sampleGames,
        absentIds: ev.absentIds,
        roleChange: ev.roleChange,
        legId: input.picks.find((p) => p.playerId === ev.beneficiaryId)?.id,
      });
    }
  }

  const fullSample = rows.filter((r) => r.sampleGames >= SPLIT_BENEFICIARY_MIN_SAMPLE);
  const pool = fullSample.length ? fullSample : rows.filter((r) => r.sampleGames >= 1);
  pool.sort((a, b) => b.rankRelativeLift - a.rankRelativeLift || b.sampleGames - a.sampleGames);
  const max = input.max ?? MAX_BENEFICIARIES;
  return pool.slice(0, max);
}

function isCountingStatMarket(market: Market): boolean {
  return (
    market === "pts" ||
    market === "reb" ||
    market === "ast" ||
    market === "3pm" ||
    market === "q1pts" ||
    market === "q1reb" ||
    market === "q1ast"
  );
}

/** Angle-tag markets that match the shared lift (not merely any counting stat). */
function marketHeadlineStat(market: Market): "pts" | "reb" | "ast" | "threes" | null {
  if (market === "pts" || market === "q1pts") return "pts";
  if (market === "reb" || market === "q1reb") return "reb";
  if (market === "ast" || market === "q1ast") return "ast";
  if (market === "3pm") return "threes";
  return null;
}

/** Stat-matched absence headline for a priced leg (not the injuries-tab ranking stat). */
export function beneficiaryHeadlineForMarket(
  ev: SharedBeneficiaryEvidence,
  market: Market
): string | null {
  if (ev.roleChange) return ev.headlineLine;
  if (!marketMatchesEvidence(market, ev)) return null;
  const stat = marketHeadlineStat(market);
  if (!stat) return null;
  const field = stat === "threes" ? "threes" : stat;
  const label = stat === "threes" ? "3pm" : stat;
  const benLast = playerLastName(ev.beneficiaryName);
  return formatAbsenceHeadlineParts({
    absentLast: ev.absentLabel,
    beneficiaryLast: benLast,
    avg: meanStat(ev.without, field),
    label,
    mins: meanStat(ev.without, "minutes"),
    season: meanStat(ev.withBaseline, field),
    games: ev.sampleGames,
    pluralAbsent: ev.absentIds.length > 1,
  });
}

function marketMatchesEvidence(market: Market, ev: SharedBeneficiaryEvidence): boolean {
  if (ev.roleChange) return isCountingStatMarket(market);
  if (market === "pts" || market === "q1pts") return ev.markets.includes("pts") || ev.markets.includes("minutes");
  if (market === "reb" || market === "q1reb") return ev.markets.includes("reb") || ev.markets.includes("minutes");
  if (market === "ast" || market === "q1ast") return ev.markets.includes("ast") || ev.markets.includes("minutes");
  if (market === "3pm") return ev.markets.includes("3pm") || ev.markets.includes("minutes");
  return false;
}

function playTagForMarket(market: Market): string | null {
  if (market === "reb" || market === "q1reb") return "playbook:R2";
  if (market === "ast" || market === "q1ast") return "playbook:R4";
  if (market === "pts" || market === "q1pts" || market === "3pm") return "playbook:R3";
  return null;
}

function legHasMatchingInjuryReason(leg: PickLeg, ev: SharedBeneficiaryEvidence): boolean {
  const texts = [
    leg.reasonLine ?? "",
    ...(leg.reasons ?? []).map((r) => (typeof r === "string" ? r : r.text)),
  ];
  const needle = ev.absentLabel.split("/")[0] ?? ev.absentLabel;
  return texts.some(
    (t) =>
      (/\bout\s*→/i.test(t) || /\brole change\b/i.test(t)) &&
      (t.includes(ev.absentLabel) ||
        (needle.length > 1 && t.includes(needle)) ||
        ev.absentIds.some((id) => t.includes(playerLastName(id))))
  );
}

/**
 * Attach shared beneficiary headlines onto priced legs (Injuries tab parity).
 * Also stamps R2–R4 when the shared row is a measured lift (not role-change).
 */
export function applySharedBeneficiaryReasonsToPicks(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam?: Map<string, string[]>;
  nameByPlayer?: Map<string, string>;
}): void {
  const byTeam = new Map<string, PickLeg[]>();
  for (const leg of input.picks) {
    const teamId =
      input.injuries.find((i) => i.playerId === leg.playerId)?.teamId ??
      [...(input.teamPlayerIdsByTeam?.entries() ?? [])].find(([, ids]) =>
        ids.includes(leg.playerId)
      )?.[0];
    // Resolve team via injury roster on same game
    let resolved = teamId;
    if (!resolved) {
      const mateInj = input.injuries.find(
        (i) => i.gameId === leg.gameId && i.teamName === leg.team
      );
      resolved = mateInj?.teamId;
    }
    if (!resolved) {
      for (const inj of input.injuries) {
        if (inj.teamName === leg.team) {
          resolved = inj.teamId;
          break;
        }
      }
    }
    if (!resolved) continue;
    const arr = byTeam.get(resolved) ?? [];
    arr.push(leg);
    byTeam.set(resolved, arr);
  }

  for (const [teamId, teamPicks] of byTeam) {
    const roster =
      input.teamPlayerIdsByTeam?.get(teamId) ??
      [
        ...new Set([
          ...teamPicks.map((p) => p.playerId),
          ...input.injuries.filter((i) => i.teamId === teamId).map((i) => i.playerId),
        ]),
      ];
    const shared = buildSharedBeneficiariesForTeam({
      injuries: input.injuries,
      teamId,
      logsByPlayer: input.logsByPlayer,
      teamPlayerIds: roster,
      nameByPlayer: input.nameByPlayer,
      picks: teamPicks,
    });
    for (const ev of shared) {
      const legs = teamPicks.filter(
        (p) => p.playerId === ev.beneficiaryId && isCountingStatMarket(p.market)
      );
      for (const leg of legs) {
        stampBeneficiaryHeadlineOnLeg(leg, ev.headlineLine, ev);
      }
    }
  }
}

function stampBeneficiaryHeadlineOnLeg(
  leg: PickLeg,
  _headlineLine: string,
  ev: Pick<
    SharedBeneficiaryEvidence,
  | "headlineLine"
    | "roleChange"
    | "sampleGames"
    | "markets"
    | "beneficiaryId"
    | "beneficiaryName"
    | "absentIds"
    | "absentLabel"
    | "without"
    | "withBaseline"
    | "compactLine"
    | "rankingStat"
    | "rankRelativeLift"
  >
): void {
  const headlineLine =
    beneficiaryHeadlineForMarket(ev as SharedBeneficiaryEvidence, leg.market) ??
    _headlineLine;
  const tabHeadline = ev.headlineLine;
  const measuredOk =
    ev.roleChange ||
    qualifiesDisplayAbsenceReason(headlineLine, leg) ||
    (tabHeadline ? qualifiesDisplayAbsenceReason(tabHeadline, leg) : false);
  if (!measuredOk) return;

  const reasons = [...(leg.reasons ?? [])];
  const pushInjury = (text: string) => {
    if (!text || reasons.some((r) => (typeof r === "string" ? r : r.text) === text)) return;
    if (!ev.roleChange && !qualifiesDisplayAbsenceReason(text, leg)) return;
    reasons.unshift({ type: "injury" as const, text });
  };
  pushInjury(headlineLine);
  if (tabHeadline && tabHeadline !== headlineLine) {
    pushInjury(tabHeadline);
  }
  leg.reasons = reasons.slice(0, 5);
  if (
    !leg.reasonLine ||
    !/\bout\s*→/i.test(leg.reasonLine) ||
    absenceReasonIsWeaker(leg.reasonLine, headlineLine)
  ) {
    leg.reasonLine = headlineLine;
  }
  if (ev.roleChange) return;
  const tag = playTagForMarket(leg.market);
  if (
    tag &&
    marketMatchesEvidence(leg.market, ev as SharedBeneficiaryEvidence) &&
    ev.sampleGames >= SPLIT_BENEFICIARY_MIN_SAMPLE &&
    qualifiesDisplayAbsenceReason(headlineLine, leg) &&
    !(leg.tags ?? []).some((t) => t.startsWith("playbook:R"))
  ) {
    leg.tags = [...(leg.tags ?? []), tag];
  }
}

function absenceReasonIsWeaker(current: string, candidate: string): boolean {
  const curGames = Number(current.match(/in (\d+) games?/)?.[1] ?? 0);
  const candGames = Number(candidate.match(/in (\d+) games?/)?.[1] ?? 0);
  if (candGames > curGames) return true;
  if (/role change/i.test(current) && !/role change/i.test(candidate)) return true;
  return false;
}

/** Injuries-tab named beneficiary with priced counting-stat legs lacking a matching injury reason. */
export function findBeneficiaryReasonMismatches(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam?: Map<string, string[]>;
  nameByPlayer?: Map<string, string>;
}): BeneficiaryReasonMismatch[] {
  const mismatches: BeneficiaryReasonMismatch[] = [];
  const seenBen = new Set<string>();
  const teamIds = new Set(input.injuries.map((i) => i.teamId));
  for (const teamId of teamIds) {
    const roster =
      input.teamPlayerIdsByTeam?.get(teamId) ??
      [
        ...new Set([
          ...input.picks.map((p) => p.playerId),
          ...input.injuries.filter((i) => i.teamId === teamId).map((i) => i.playerId),
        ]),
      ];
    const outs = input.injuries.filter(
      (i) => i.teamId === teamId && isOutOrDoubtful(i.status)
    );
    for (const inj of outs) {
      const rows = buildSplitBeneficiaryRowsForInjury(inj, {
        injuries: input.injuries,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: roster,
        nameByPlayer: input.nameByPlayer,
      });
      for (const row of rows) {
        const key = `${inj.playerId}:${row.playerId}`;
        if (seenBen.has(key)) continue;
        const priced = input.picks.filter(
          (p) =>
            p.playerId === row.playerId &&
            isCountingStatMarket(p.market) &&
            ((p.bestPrice != null && p.bestPrice > 1) ||
              Object.values(p.bookiePrices ?? {}).some((v) => v > 1))
        );
        if (!priced.length) continue;
        const ev: SharedBeneficiaryEvidence = {
          beneficiaryId: row.playerId,
          beneficiaryName: row.playerName,
          absentIds: row.absentIds ?? [inj.playerId],
          absentLabel: combinedAbsentLabel(
            (row.absentIds ?? [inj.playerId]).map(
              (id) =>
                input.injuries.find((i) => i.playerId === id)?.playerName ??
                input.nameByPlayer?.get(id) ??
                id
            )
          ),
          without: [],
          withBaseline: [],
          roleChange: !!row.roleChange,
          sampleGames: row.sampleGames,
          compactLine: row.line,
          headlineLine: row.headlineLine,
          rankingStat: "pts",
          rankRelativeLift: row.rankRelativeLift,
          markets: ["pts", "ast", "reb", "3pm"],
        };
        const missing = priced.filter((leg) => !legHasMatchingInjuryReason(leg, ev));
        if (!missing.length) continue;
        seenBen.add(key);
        mismatches.push({
          injuryPlayerId: inj.playerId,
          injuryPlayerName: inj.playerName,
          beneficiaryId: row.playerId,
          beneficiaryName: row.playerName,
          tabLine: row.line,
          pricedLegIds: missing.map((l) => l.id),
        });
      }
    }
  }
  return mismatches;
}
