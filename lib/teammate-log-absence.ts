import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "./injury-match.js";
import { teammateReturnProbability } from "./role-risk.js";

export const REGULAR_MINUTES_AVG = 24;

export function isSeasonRegular(logs: PlayerGameLog[]): boolean {
  const played = logsForModelRates(logs);
  if (!played.length) return false;
  const avg = played.reduce((s, g) => s + g.minutes, 0) / played.length;
  return avg >= REGULAR_MINUTES_AVG;
}

export function playerAbsentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  const row = logs.find((g) => g.gameId === gameId);
  return !row || row.minutes < 1;
}

export function teamGamesChronological(
  gameLogsByPlayer: Map<string, PlayerGameLog[]>,
  playerIds: string[]
): { gameId: string; date: string }[] {
  const byId = new Map<string, string>();
  for (const pid of playerIds) {
    const plogs = gameLogsByPlayer.get(pid);
    if (!plogs?.length) continue;
    for (const g of plogs) {
      if (g.minutes >= 1 && g.date) {
        const prev = byId.get(g.gameId);
        if (!prev || g.date > prev) byId.set(g.gameId, g.date);
      }
    }
  }
  return [...byId.entries()]
    .map(([gameId, date]) => ({ gameId, date }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function absentInLast10TeamGames(
  teammateLogs: PlayerGameLog[],
  teamGames: { gameId: string; date: string }[]
): number {
  return teamGames.slice(0, 10).filter((tg) => playerAbsentInGame(teammateLogs, tg.gameId)).length;
}

/** Regular absent in ≥3 of beneficiary's last 10 played games. */
export function absentInBeneficiaryLast10(
  beneficiaryLogs: PlayerGameLog[],
  regularLogs: PlayerGameLog[]
): number {
  const recent = [...beneficiaryLogs]
    .filter((g) => g.minutes >= 1)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);
  return recent.filter((g) => playerAbsentInGame(regularLogs, g.gameId)).length;
}

export function missedInLast10FromTeamLogs(
  playerLogs: PlayerGameLog[],
  gameLogsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): number {
  const teamGames = teamGamesChronological(gameLogsByPlayer, teamPlayerIds);
  return absentInLast10TeamGames(playerLogs, teamGames);
}

export function expectedReturnerPPlay(
  player: Pick<PlayerProfile, "id" | "name" | "teamId">,
  injuries: InjuryEntry[]
): number {
  const inj = findInjuryForPlayer(injuries, player);
  if (!inj) return 1;
  if (isOutOrDoubtful(inj.status)) return 0;
  if (inj.status === "Available") return 1;
  const p = teammateReturnProbability(inj.status);
  return p ?? 1;
}

export function shrinkWithSample(withCount: number, withoutCount: number): number {
  const n = withoutCount;
  let shrink = n / (n + 5);
  if (withCount < 5) shrink *= withCount / 5;
  return shrink;
}

/** Share of last five *team* games the player logged minutes (log-absent counts as missed). */
export function sharePlayedLast5TeamGames(
  playerLogs: PlayerGameLog[],
  teamGames: { gameId: string; date: string }[]
): number {
  const recent = teamGames.slice(0, 5);
  if (!recent.length) return 0;
  const played = recent.filter((tg) => !playerAbsentInGame(playerLogs, tg.gameId)).length;
  return played / recent.length;
}