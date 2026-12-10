import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import type { H2hMeetingSummary } from "./h2h-cache-types.js";
import { statValue } from "./leg-history.js";
import { teamTricode } from "./team-abbrev.js";
import { espnSeasonYearForDate } from "./h2h-season-label.js";

export const H2H_BLEND_MAX = 0.05;
export const H2H_MIN_MEETINGS_REASON = 2;
export const H2H_MIN_MEETINGS_PRICING = 3;

/** Regular-season games vs this opponent (current + prior two seasons) — cache window only. */
export const H2H_SEASON_FLOOR = "2023-10-01";

/** ESPN `season` query param (end year): Oct–Dec uses Y+1, else Y. */
export function espnSeasonYearsForH2h(asOf: Date): [number, number, number] {
  const y = asOf.getUTCFullYear();
  const current = asOf.getUTCMonth() >= 9 ? y + 1 : y;
  return [current, current - 1, current - 2];
}

export function espnCurrentAndPriorSeasonYears(asOf: Date): [number, number] {
  const [current, prior] = espnSeasonYearsForH2h(asOf);
  return [current, prior];
}

export type H2hLineupContext = {
  playerTeamStartersTonight: string[];
  opponentStartersTonight: string[];
  playerTeamGameStarters: Map<string, Set<string>>;
  opponentTeamGameStarters: Map<string, Set<string>>;
};

export type H2hPublishSnapshot = {
  n: number;
  nDisplay: number;
  hits: number;
  qualifyingSeasons: number[];
  appliedWeight: number;
  lineupDiscountedGames: number;
};

export type H2hVsOpponent = {
  /** Raw meeting count for display copy. */
  meetings: number;
  hits: number;
  statAvg: number;
  minutesAvg: number;
  /** Weighted meeting count for pricing (lineup-discounted games = 0.5). */
  effectiveMeetings: number;
  weightedHits: number;
  qualifyingSeasons: number[];
  blendWeight: number;
  lineupDiscountedGames: number;
};

function normOpp(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}

function matchesOpponent(
  g: PlayerGameLog,
  opponentTeamId: string,
  opponentName?: string
): boolean {
  if (g.opponentTeamId && g.opponentTeamId === opponentTeamId) return true;
  if (!opponentName) return false;
  const target = normOpp(opponentName);
  const opp = normOpp((g as PlayerGameLog & { opponent?: string }).opponent ?? "");
  if (!opp) return false;
  return (
    opp.includes(target) ||
    target.includes(opp) ||
    opp.split(" ").pop() === target.split(" ").pop()
  );
}

export function filterH2hLogs(
  logs: PlayerGameLog[],
  opponentTeamId: string,
  opponentName?: string
): PlayerGameLog[] {
  return logs
    .filter(
      (g) =>
        matchesOpponent(g, opponentTeamId, opponentName) &&
        g.date.slice(0, 10) >= H2H_SEASON_FLOOR &&
        g.minutes >= 1
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function summarizeH2hMeetings(
  playerId: string,
  opponentTeamId: string,
  logs: PlayerGameLog[],
  opponentName?: string
): H2hMeetingSummary | null {
  const vs = filterH2hLogs(logs, opponentTeamId, opponentName);
  if (vs.length < 3) return null;
  const n = vs.length;
  const sum = (pick: (g: PlayerGameLog) => number) =>
    vs.reduce((s, g) => s + pick(g), 0) / n;
  return {
    playerId,
    opponentTeamId,
    meetings: n,
    dates: vs.map((g) => g.date.slice(0, 10)),
    ptsAvg: sum((g) => coalescePts(g.pts)),
    rebAvg: sum((g) => g.reb),
    astAvg: sum((g) => g.ast),
    threesAvg: sum((g) => g.threes),
    cachedAt: new Date().toISOString(),
  };
}

function lineupMismatchCount(then: Set<string> | undefined, tonight: string[]): number {
  if (!then?.size || !tonight.length) return 0;
  const t = new Set(tonight);
  let diff = 0;
  for (const id of then) if (!t.has(id)) diff += 1;
  for (const id of t) if (!then.has(id)) diff += 1;
  return diff;
}

function gameLineupWeight(
  gameId: string,
  lineup: H2hLineupContext | undefined
): number {
  if (!lineup) return 1;
  const playerDiff = lineupMismatchCount(
    lineup.playerTeamGameStarters.get(gameId),
    lineup.playerTeamStartersTonight
  );
  const oppDiff = lineupMismatchCount(
    lineup.opponentTeamGameStarters.get(gameId),
    lineup.opponentStartersTonight
  );
  if (playerDiff >= 2 || oppDiff >= 2) return 0.5;
  return 1;
}

/** H2H games vs opponent in the current and prior ESPN season through `asOf`. */
export function filterH2hLogsTwoSeasons(
  logs: PlayerGameLog[],
  opponentTeamId: string,
  opponentName: string | undefined,
  asOf: Date
): PlayerGameLog[] {
  const [current, prior] = espnCurrentAndPriorSeasonYears(asOf);
  const floor = `${prior - 1}-10-01`;
  const asOfYmd = asOf.toISOString().slice(0, 10);
  return filterH2hLogs(logs, opponentTeamId, opponentName).filter((g) => {
    const d = g.date.slice(0, 10);
    return d >= floor && d <= asOfYmd;
  });
}

function h2hSeasonsLabel(seasons: number[], asOf: Date): string {
  const [current, prior] = espnCurrentAndPriorSeasonYears(asOf);
  const hasCurrent = seasons.includes(current);
  const hasPrior = seasons.includes(prior);
  if (hasCurrent && hasPrior) return "this + last season";
  if (hasCurrent) return "this season";
  if (hasPrior) return "last season";
  return "recent seasons";
}

export function computeH2hVsOpponent(input: {
  logs: PlayerGameLog[];
  defendingTeamId: string;
  opponentName?: string;
  market: Market;
  line: number;
  asOf: Date;
  lineup?: H2hLineupContext;
}): H2hVsOpponent | null {
  const vs = filterH2hLogsTwoSeasons(
    input.logs,
    input.defendingTeamId,
    input.opponentName,
    input.asOf
  );
  if (!vs.length) return null;

  let hits = 0;
  let weightedHits = 0;
  let effectiveMeetings = 0;
  let statSum = 0;
  let minSum = 0;
  let statN = 0;
  let lineupDiscountedGames = 0;
  const seasonSet = new Set<number>();

  for (const g of vs) {
    const weight = gameLineupWeight(g.gameId, input.lineup);
    if (weight < 1) lineupDiscountedGames += 1;
    effectiveMeetings += weight;
    seasonSet.add(espnSeasonYearForDate(g.date.slice(0, 10)));

    const v = statValue(g, input.market);
    if (v != null) {
      statSum += v;
      statN += 1;
      if (v >= input.line) {
        hits += 1;
        weightedHits += weight;
      }
    }
    minSum += g.minutes;
  }

  const meetings = vs.length;
  const qualifyingSeasons = [...seasonSet].sort((a, b) => b - a);
  const blendWeight = h2hModelBlendWeight(effectiveMeetings);

  return {
    meetings,
    hits,
    statAvg: statN ? statSum / statN : 0,
    minutesAvg: meetings ? minSum / meetings : 0,
    effectiveMeetings,
    weightedHits,
    qualifyingSeasons,
    blendWeight,
    lineupDiscountedGames,
  };
}

export function h2hPublishSnapshot(summary: H2hVsOpponent | null): H2hPublishSnapshot | undefined {
  if (!summary) return undefined;
  return {
    n: summary.effectiveMeetings,
    nDisplay: summary.meetings,
    hits: summary.hits,
    qualifyingSeasons: summary.qualifyingSeasons,
    appliedWeight: summary.blendWeight,
    lineupDiscountedGames: summary.lineupDiscountedGames,
  };
}

export function h2hHitRate(summary: H2hVsOpponent): number {
  if (summary.effectiveMeetings < 1e-9) return 0;
  return summary.weightedHits / summary.effectiveMeetings;
}

/** Blend weight is zero below 3 effective meetings; capped at 5%. */
export function h2hModelBlendWeight(effectiveMeetings: number): number {
  if (effectiveMeetings < H2H_MIN_MEETINGS_PRICING) return 0;
  const extra = Math.max(0, effectiveMeetings - H2H_MIN_MEETINGS_PRICING);
  return Math.min(H2H_BLEND_MAX, 0.03 + extra * 0.0075);
}

export function applyH2hBlendToModelP(modelP: number, summary: H2hVsOpponent | null): number {
  if (!summary || summary.effectiveMeetings < H2H_MIN_MEETINGS_PRICING) return modelP;
  const w = summary.blendWeight;
  if (w <= 0) return modelP;
  const h2hP = h2hHitRate(summary);
  const blended = (1 - w) * modelP + w * h2hP;
  return Math.min(0.95, Math.max(0.02, blended));
}

export function h2hReasonLine(input: {
  summary: H2hVsOpponent;
  market: Market;
  line: number;
  opponentName?: string;
  defendingTeamId?: string;
  asOf?: Date;
}): string {
  const opp = teamTricode(input.opponentName ?? input.defendingTeamId ?? "opp");
  const { meetings, hits } = input.summary;
  const seasonLabel = h2hSeasonsLabel(
    input.summary.qualifyingSeasons,
    input.asOf ?? new Date()
  );
  return `H2H: ${hits}/${meetings} at this line vs ${opp} (${seasonLabel})`;
}

export function h2hSheetLineFromSummary(
  summary: H2hVsOpponent,
  market: Market,
  line: number,
  opponentName?: string,
  defendingTeamId?: string,
  asOf?: Date
): string {
  const reason = h2hReasonLine({
    summary,
    market,
    line,
    opponentName,
    defendingTeamId,
    asOf,
  });
  const minStr =
    summary.minutesAvg > 0
      ? ` · ${summary.minutesAvg.toFixed(0)} min avg`
      : "";
  const avgStr = summary.statAvg > 0 ? ` · stat avg ${summary.statAvg.toFixed(1)}` : "";
  return `${reason}${avgStr}${minStr}`;
}

export function h2hIsSupportive(summary: H2hVsOpponent, line: number): boolean {
  if (summary.meetings < H2H_MIN_MEETINGS_REASON) return false;
  if (summary.hits === summary.meetings) return true;
  if (summary.statAvg + 1e-9 >= line) return true;
  const need = Math.ceil(summary.meetings * 0.5);
  return summary.hits >= need;
}

export function h2hReasonSupportive(text: string, leg: PickLeg): boolean {
  if (/^best this season:/i.test(text)) return (leg.probability ?? 1) < 0.25;
  const neutral = text.match(
    /^H2H:\s*(\d+)\/(\d+)\s+at this line vs /i
  );
  if (neutral) {
    const hits = Number(neutral[1]);
    const total = Number(neutral[2]);
    if (!Number.isFinite(hits) || !Number.isFinite(total) || total < 2) return false;
    return h2hIsSupportive(
      {
        meetings: total,
        hits,
        statAvg: 0,
        minutesAvg: 0,
        effectiveMeetings: total,
        weightedHits: hits,
        qualifyingSeasons: [],
        blendWeight: 0,
        lineupDiscountedGames: 0,
      },
      leg.line
    );
  }
  const m = text.match(
    /^vs .+:\s*(\d+)\/(\d+)\s+at\s+([\d.]+)\+\s+\S+\s+\(avg\s+([\d.]+)\)/i
  );
  if (!m) {
    if (/hit .+ in all \d+ vs|meeting avg| of \d+ .+ vs /i.test(text)) return true;
    return false;
  }
  const hits = Number(m[1]);
  const total = Number(m[2]);
  const line = Number(m[3]);
  const avg = Number(m[4]);
  if (!Number.isFinite(hits) || !Number.isFinite(total) || total < 2) return false;
  return h2hIsSupportive(
    {
      meetings: total,
      hits,
      statAvg: avg,
      minutesAvg: 0,
      effectiveMeetings: total,
      weightedHits: hits,
      qualifyingSeasons: [],
      blendWeight: 0,
      lineupDiscountedGames: 0,
    },
    line
  );
}

export function h2hAsOfFromSlateDate(slateDate?: string): Date {
  if (slateDate && /^\d{4}-\d{2}-\d{2}$/.test(slateDate)) {
    return new Date(`${slateDate}T17:00:00.000Z`);
  }
  return new Date();
}