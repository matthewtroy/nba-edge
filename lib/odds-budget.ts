/** Pure odds credit budgeting (no I/O). */

import { oddsReserveCredits } from "./odds-reserve.js";

export interface OddsBudgetConfig {
  monthlyLimit: number;
  resetDay: number;
  pretipPull: boolean;
  creditsRemaining?: number;
  creditsUsedThisMonth?: number;
  /** Rolling average credits per game event pull (default 10). */
  creditsPerGame?: number;
  /** Flat credits held in reserve (default from ODDS_RESERVE_CREDITS). */
  reserveCredits?: number;
}

export interface AllowanceResult {
  allowance: number;
  pullsLeft: number;
  reserve: number;
  spendable: number;
  approxGames: number;
  creditsPerGame: number;
}

export function sydneyYmd(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
}

export function sydneyWallClock(now: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { hour: get("hour"), minute: get("minute") };
}

function sydneyMonthYear(d: Date): { y: number; m: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  return {
    y: Number(parts.find((p) => p.type === "year")?.value),
    m: Number(parts.find((p) => p.type === "month")?.value),
  };
}

/** Calendar days until the next reset_day (inclusive of today's slot if before 9pm). */
export function daysUntilReset(now: Date, resetDay: number): number {
  const { y, m } = sydneyMonthYear(now);
  const day = Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      day: "numeric",
    }).format(now)
  );
  let targetY = y;
  let targetM = m;
  if (day >= resetDay) {
    targetM += 1;
    if (targetM > 12) {
      targetM = 1;
      targetY += 1;
    }
  }
  const resetDate = new Date(
    Date.UTC(targetY, targetM - 1, resetDay, 12, 0, 0)
  );
  const todayNoon = new Date(sydneyYmd(now) + "T12:00:00Z");
  const diffMs = resetDate.getTime() - todayNoon.getTime();
  return Math.max(1, Math.ceil(diffMs / 86400000));
}

export function pullsLeftBeforeReset(now: Date, config: OddsBudgetConfig): number {
  const days = daysUntilReset(now, config.resetDay);
  const perDay = config.pretipPull ? 2 : 1;
  return days * perDay;
}

export function computeAllowance(
  now: Date,
  config: OddsBudgetConfig
): AllowanceResult {
  const remaining =
    config.creditsRemaining ??
    Math.max(0, config.monthlyLimit - (config.creditsUsedThisMonth ?? 0));
  const reserve = config.reserveCredits ?? oddsReserveCredits();
  const spendable = Math.max(0, remaining - reserve);
  const pullsLeft = pullsLeftBeforeReset(now, config);
  const allowance =
    pullsLeft > 0 ? Math.floor(spendable / pullsLeft) : spendable;
  const creditsPerGame = config.creditsPerGame ?? 10;
  const approxGames = Math.max(
    0,
    Math.floor(Math.max(0, allowance - 1) / creditsPerGame)
  );
  return { allowance, pullsLeft, reserve, spendable, approxGames, creditsPerGame };
}

export function formatBudgetLog(allowance: AllowanceResult, remaining: number): string {
  return (
    `budget: remaining ${remaining}, reserve ${allowance.reserve}, ` +
    `pulls left ${allowance.pullsLeft}, allowance ${allowance.allowance} credits ` +
    `≈ ${allowance.approxGames} games at ${allowance.creditsPerGame}/game`
  );
}

/** Select top-ranked games until per-pull game budget (excludes list-events credit). */
export function selectGamesForAllowance<T extends { gameId: string }>(
  ranked: T[],
  allowanceCredits: number,
  listEventCost = 1,
  creditsPerGame = 1
): T[] {
  const budget = Math.max(0, allowanceCredits - listEventCost);
  if (budget <= 0) return [];
  const maxGames = Math.floor(budget / Math.max(1, creditsPerGame));
  return ranked.slice(0, maxGames);
}

export function shouldPauseForReserve(
  creditsRemaining: number | undefined,
  reserveCredits?: number
): boolean {
  if (creditsRemaining === undefined) return false;
  const reserve = reserveCredits ?? oddsReserveCredits();
  return creditsRemaining < reserve;
}

/** Max full-game event pulls affordable above flat reserve (minus list-events credit). */
export function maxGamesAboveReserve(
  creditsRemaining: number,
  creditsPerGame: number,
  listEventCost = 1,
  reserveCredits?: number
): number {
  const reserve = reserveCredits ?? oddsReserveCredits();
  const spendable = Math.max(0, creditsRemaining - reserve - listEventCost);
  return Math.floor(spendable / Math.max(1, creditsPerGame));
}

/** 8 markets × 1 AU region on the event-odds endpoint (see odds-coverage). */
export function officialPublishCreditsPerGame(marketsPerEvent: number): number {
  return marketsPerEvent;
}

export function isFullSlateOfficialPull(
  trigger: string | undefined,
  publishNow: boolean
): boolean {
  return (
    publishNow || trigger === "scheduled_9pm" || trigger === "scheduled_950"
  );
}

export function fullSlatePullCreditNeed(
  gameCount: number,
  creditsPerGame: number,
  listEventCost = 1
): number {
  return listEventCost + gameCount * creditsPerGame;
}

export function officialPublishAffordable(
  creditsRemaining: number,
  gameCount: number,
  creditsPerGame: number,
  reserveCredits?: number,
  listEventCost = 1
): { ok: boolean; need: number; have: number } {
  const reserve = reserveCredits ?? oddsReserveCredits();
  const have = Math.max(0, creditsRemaining - reserve);
  const need = fullSlatePullCreditNeed(gameCount, creditsPerGame, listEventCost);
  return { ok: have >= need, need, have };
}

export function officialPublishInsufficientLog(
  label: "publish_now" | "scheduled_9pm",
  gameCount: number,
  need: number,
  have: number
): string {
  return `${label}: not enough credits for ${gameCount} games (need ${need}, have ${have})`;
}