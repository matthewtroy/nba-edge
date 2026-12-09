import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import type { H2hMeetingSummary } from "./h2h-cache-types.js";
import { statValue } from "./leg-history.js";
import { shortTeamName } from "./ordinal.js";
import { normalizeLegReasons } from "./leg-reason-types.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { STARTER_REPLACED_TAG } from "./leg-rules/starter-replaced.js";
import { R1_RATE_TAG } from "./r1-rate.js";

export const H2H_CAUTION_TAG = "H2H caution";
export const H2H_BLEND_MAX = 0.15;
export const H2H_MIN_MEETINGS_REASON = 2;
export const H2H_MIN_MEETINGS_CARD_BLOCK = 3;

/** Regular-season games vs this opponent (current + prior two seasons). */
export const H2H_SEASON_FLOOR = "2023-10-01";

/** ESPN `season` query param (end year): Oct–Dec uses Y+1, else Y. */
export function espnSeasonYearsForH2h(asOf: Date): [number, number, number] {
  const y = asOf.getUTCFullYear();
  const current = asOf.getUTCMonth() >= 9 ? y + 1 : y;
  return [current, current - 1, current - 2];
}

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
    ptsAvg: sum((g) => g.pts),
    rebAvg: sum((g) => g.reb),
    astAvg: sum((g) => g.ast),
    threesAvg: sum((g) => g.threes),
    cachedAt: new Date().toISOString(),
  };
}

export type H2hVsOpponent = {
  meetings: number;
  hits: number;
  statAvg: number;
  minutesAvg: number;
};

function marketStatWord(market: Market): string {
  if (market === "3pm") return "3pm";
  const s = market.replace(/^q1/, "");
  if (s === "reb") return "reb";
  if (s === "ast") return "ast";
  if (s === "threes") return "3pm";
  return "pts";
}

/** H2H games vs opponent in the current and prior ESPN season through `asOf`. */
export function filterH2hLogsTwoSeasons(
  logs: PlayerGameLog[],
  opponentTeamId: string,
  opponentName: string | undefined,
  asOf: Date
): PlayerGameLog[] {
  const [current, prior] = espnSeasonYearsForH2h(asOf);
  const floor = `${prior - 1}-10-01`;
  const asOfYmd = asOf.toISOString().slice(0, 10);
  return filterH2hLogs(logs, opponentTeamId, opponentName).filter((g) => {
    const d = g.date.slice(0, 10);
    return d >= floor && d <= asOfYmd;
  });
}

export function computeH2hVsOpponent(input: {
  logs: PlayerGameLog[];
  defendingTeamId: string;
  opponentName?: string;
  market: Market;
  line: number;
  asOf: Date;
}): H2hVsOpponent | null {
  const vs = filterH2hLogsTwoSeasons(
    input.logs,
    input.defendingTeamId,
    input.opponentName,
    input.asOf
  );
  if (!vs.length) return null;
  let hits = 0;
  let statSum = 0;
  let minSum = 0;
  let statN = 0;
  for (const g of vs) {
    const v = statValue(g, input.market);
    if (v != null) {
      statSum += v;
      statN += 1;
      if (v >= input.line) hits += 1;
    }
    minSum += g.minutes;
  }
  const meetings = vs.length;
  return {
    meetings,
    hits,
    statAvg: statN ? statSum / statN : 0,
    minutesAvg: meetings ? minSum / meetings : 0,
  };
}

export function h2hHitRate(summary: H2hVsOpponent): number {
  if (summary.meetings < 1) return 0;
  return summary.hits / summary.meetings;
}

/** Blend weight grows with sample size; capped at 15%. Requires n ≥ 2. */
export function h2hModelBlendWeight(meetings: number): number {
  if (meetings < H2H_MIN_MEETINGS_REASON) return 0;
  const extra = Math.max(0, meetings - 2);
  return Math.min(H2H_BLEND_MAX, 0.08 + extra * 0.025);
}

export function applyH2hBlendToModelP(modelP: number, summary: H2hVsOpponent | null): number {
  if (!summary || summary.meetings < H2H_MIN_MEETINGS_REASON) return modelP;
  const w = h2hModelBlendWeight(summary.meetings);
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
}): string {
  const opp = shortTeamName(input.opponentName ?? input.defendingTeamId ?? "opp");
  const statWord = marketStatWord(input.market);
  const { meetings, hits, statAvg } = input.summary;
  const avgStr = statAvg.toFixed(1);
  const lineStr =
    Number.isInteger(input.line) ? String(input.line) : input.line.toFixed(1);
  return `vs ${opp}: ${hits}/${meetings} at ${lineStr}+ ${statWord} (avg ${avgStr})`;
}

export function h2hSheetLineFromSummary(
  summary: H2hVsOpponent,
  market: Market,
  line: number,
  opponentName?: string,
  defendingTeamId?: string
): string {
  const reason = h2hReasonLine({
    summary,
    market,
    line,
    opponentName,
    defendingTeamId,
  });
  const minStr =
    summary.minutesAvg > 0
      ? ` · ${summary.minutesAvg.toFixed(0)} min`
      : "";
  return `${reason}${minStr}`;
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
  return h2hIsSupportive({ meetings: total, hits, statAvg: avg, minutesAvg: 0 }, line);
}

/** Role or injury shift since prior meetings — do not block Main Play / Double Up. */
export function h2hRoleOrInjuryExempt(leg: PickLeg): boolean {
  if (leg.absenceAdjusted) return true;
  if ((leg.tags ?? []).includes(STARTER_REPLACED_TAG)) return true;
  if ((leg.tags ?? []).includes(R1_RATE_TAG)) return true;
  if ((leg.tags ?? []).includes("former_team")) return true;
  const play = playbookPlayFromLeg(leg);
  if (play === "R1" || play === "R2" || play === "R3" || play === "R4") return true;
  for (const r of normalizeLegReasons(leg.reasons ?? [])) {
    if (r.type === "injury" && isInjuryRedistributionReason(r.text)) return true;
    if (/^role risk:/i.test(r.text)) return true;
  }
  return false;
}

export function h2hZeroHitsAtLine(summary: H2hVsOpponent | null): boolean {
  return summary != null && summary.meetings >= H2H_MIN_MEETINGS_CARD_BLOCK && summary.hits === 0;
}

export function h2hBlocksMainPlayDoubleUp(leg: PickLeg, summary: H2hVsOpponent | null): boolean {
  if (!h2hZeroHitsAtLine(summary)) return false;
  return !h2hRoleOrInjuryExempt(leg);
}

export function h2hBlocksMainPlayDoubleUpFromLeg(leg: PickLeg): boolean {
  if (!leg.h2hVsOpp) return false;
  return h2hBlocksMainPlayDoubleUp(leg, leg.h2hVsOpp);
}

export function h2hWarnsSgm(summary: H2hVsOpponent | null): boolean {
  return h2hZeroHitsAtLine(summary);
}

export function h2hAsOfFromSlateDate(slateDate?: string): Date {
  if (slateDate && /^\d{4}-\d{2}-\d{2}$/.test(slateDate)) {
    return new Date(`${slateDate}T17:00:00.000Z`);
  }
  return new Date();
}