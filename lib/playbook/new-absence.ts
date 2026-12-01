import type { PlayerGameLog } from "../types.js";
import {
  playerAbsentInGame,
  teamGamesChronological,
} from "../teammate-log-absence.js";

export type AbsenceFreshness = "NEW" | "ESTABLISHED";

export const ABSENCE_FRESHNESS_TAG_PREFIX = "absence-freshness:";

/** Consecutive team games missed from the most recent team game backward. */
export function consecutiveTeamGamesMissed(
  absentLogs: PlayerGameLog[],
  teamGames: { gameId: string; date: string }[]
): number {
  let n = 0;
  for (const tg of teamGames) {
    if (playerAbsentInGame(absentLogs, tg.gameId)) n += 1;
    else break;
  }
  return n;
}

/** Fallback when team schedule is thin: count head of absent player's log. */
export function consecutiveMissedFromPlayerLog(logs: PlayerGameLog[]): number {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let n = 0;
  for (const g of sorted) {
    if (g.minutes < 1) n += 1;
    else break;
  }
  return n;
}

export function absenceFreshnessFromMissedCount(missed: number): AbsenceFreshness {
  if (missed <= 2) return "NEW";
  return "ESTABLISHED";
}

export function playbookAbsenceFreshnessForPlayer(
  absentLogs: PlayerGameLog[],
  teamGames?: { gameId: string; date: string }[]
): AbsenceFreshness {
  const missed = teamGames?.length
    ? consecutiveTeamGamesMissed(absentLogs, teamGames)
    : consecutiveMissedFromPlayerLog(absentLogs);
  return absenceFreshnessFromMissedCount(Math.max(missed, 1));
}

export function teamGamesForAbsent(
  absentLogs: PlayerGameLog[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): { gameId: string; date: string }[] {
  return teamGamesChronological(logsByPlayer, teamPlayerIds);
}

/** Primary vs secondary absence for a beneficiary leg (cause with fewest missed games wins NEW tie). */
export function playbookAbsenceFreshnessForCauses(
  causeIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): AbsenceFreshness {
  const teamGames = teamGamesForAbsent([], logsByPlayer, teamPlayerIds);
  let bestMissed = 999;
  for (const id of causeIds) {
    const logs = logsByPlayer.get(id) ?? [];
    const missed = teamGames.length
      ? consecutiveTeamGamesMissed(logs, teamGames)
      : consecutiveMissedFromPlayerLog(logs);
    if (missed < bestMissed) bestMissed = missed;
  }
  if (bestMissed === 999) return "NEW";
  return absenceFreshnessFromMissedCount(Math.max(bestMissed, 1));
}

/** @deprecated — eligibility is always true; freshness replaces new-only gating. */
export function playbookAbsenceIsNewForBeneficiary(
  absentLogs: PlayerGameLog[],
  _beneficiaryLogs: PlayerGameLog[],
  teamGames?: { gameId: string; date: string }[]
): boolean {
  return playbookAbsenceFreshnessForPlayer(absentLogs, teamGames) === "NEW";
}

export function freshnessTag(freshness: AbsenceFreshness): string {
  return `${ABSENCE_FRESHNESS_TAG_PREFIX}${freshness}`;
}

export function absenceFreshnessFromLeg(tags: string[]): AbsenceFreshness | undefined {
  const t = tags.find((x) => x.startsWith(ABSENCE_FRESHNESS_TAG_PREFIX));
  if (!t) return undefined;
  const v = t.slice(ABSENCE_FRESHNESS_TAG_PREFIX.length);
  return v === "NEW" || v === "ESTABLISHED" ? v : undefined;
}