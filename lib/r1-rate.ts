import type { PickLeg, PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { probMarketOver } from "./distributions.js";
import { playerLastName } from "./player-last-name.js";
import { positionBucket } from "./position-bucket.js";
import { SAMPLE_SHRINK_K } from "./sample-probability.js";

export const R1_RATE_TAG = "R1-rate";

/** One R1-rate player can fill only one leg on a card. */
export function duplicateCappedPlayer(legs: PickLeg[]): boolean {
  const seen = new Set<string>();
  for (const leg of legs) {
    if (!(leg.tags ?? []).includes(R1_RATE_TAG)) continue;
    if (seen.has(leg.playerId)) return true;
    seen.add(leg.playerId);
  }
  return false;
}
export const R1_RATE_PROB_CAP = 0.92;

const STEP_PER_GAME = 1.5;
/** Short night is a side draw, not a second copy of the projected minutes. */
const SHORT_NIGHT_WEIGHT = 0.2;
const SHORT_NIGHT_MINUTES = 10;
const MIN_PEER_SAMPLE = 8;

export type R1RateStat = "pts" | "reb" | "ast" | "3pm";

export type R1Peer = {
  id: string;
  position?: string;
  teamId?: string;
  logs: PlayerGameLog[];
};

export type R1RateStatRow = {
  stat: R1RateStat;
  perMinute: number;
  topPercent: 5 | 10;
  shrunkRate: number;
  positionLabel: string;
};

export type R1RateAssessment = {
  projectedMinutes: number;
  minutesCap: number;
  gamesBack: number | null;
  stats: R1RateStatRow[];
  evidence: (stat: R1RateStat) => string;
};

function median(values: number[]): number {
  const nums = [...values].sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  if (!nums.length) return 0;
  if (nums.length % 2) return nums[mid]!;
  return (nums[mid - 1]! + nums[mid]!) / 2;
}

function played(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logsForModelRates(logs)].sort((a, b) => b.date.localeCompare(a.date));
}

function statOf(game: PlayerGameLog, stat: R1RateStat): number {
  if (stat === "3pm") return game.threes ?? 0;
  return game[stat] ?? 0;
}

function perMinute(games: PlayerGameLog[], stat: R1RateStat): number {
  const mins = games.reduce((sum, game) => sum + game.minutes, 0);
  if (mins <= 0) return 0;
  return games.reduce((sum, game) => sum + statOf(game, stat), 0) / mins;
}

function positionLabel(position?: string): string {
  const bucket = positionBucket(position);
  if (bucket === "C") return "centres";
  if (bucket === "F") return "forwards";
  return "guards";
}

function returnStretch(
  logs: PlayerGameLog[],
  teamGames: { gameId: string; date: string }[]
): { playedBack: number; firstMinutes: number } | null {
  if (!teamGames.length) return null;
  const byId = new Map(logs.map((game) => [game.gameId, game]));
  const schedule = [...teamGames].sort((a, b) => b.date.localeCompare(a.date));
  const back: PlayerGameLog[] = [];
  let missed = 0;
  let inGap = false;
  for (const game of schedule) {
    const row = byId.get(game.gameId);
    const didPlay = !!row && row.minutes >= 1;
    if (!inGap) {
      if (didPlay && row) {
        back.push(row);
        if (back.length > 6) return null;
        continue;
      }
      if (!back.length) return null;
      inGap = true;
      missed = 1;
      continue;
    }
    if (!didPlay) {
      missed += 1;
      continue;
    }
    break;
  }
  if (missed < 5 || back.length < 1 || back.length > 6) return null;
  const first = [...back].reverse()[0]!;
  return { playedBack: back.length, firstMinutes: first.minutes };
}

function teamSchedule(teamId: string | undefined, peers: R1Peer[]): { gameId: string; date: string }[] {
  if (!teamId) return [];
  const seen = new Set<string>();
  const games: { gameId: string; date: string }[] = [];
  for (const peer of peers) {
    if (String(peer.teamId ?? "") !== String(teamId)) continue;
    for (const game of peer.logs) {
      if (!game.gameId || seen.has(game.gameId)) continue;
      seen.add(game.gameId);
      games.push({ gameId: game.gameId, date: game.date });
    }
  }
  return games;
}

function minutesAreRising(newestFirst: PlayerGameLog[]): boolean {
  if (newestFirst.length < 3) return false;
  const ordered = [...newestFirst].reverse();
  return ordered.every((game, index) => index === 0 || game.minutes > ordered[index - 1]!.minutes + 0.5);
}

function overAtMean(stat: R1RateStat, line: number, mean: number): number {
  const market = stat === "3pm" ? "3pm" : stat;
  return probMarketOver(market, mean, line);
}

/**
 * Over-probability at the quoted per-minute rate × minutes. A 20% draw at
 * about 10 minutes is the short night. The rate is not shrunk again here.
 */
export function r1RateOverProbability(
  stat: R1RateStat,
  line: number,
  perMinute: number,
  projectedMinutes: number
): number {
  const shortMinutes = Math.min(SHORT_NIGHT_MINUTES, Math.max(8, projectedMinutes * 0.5));
  const main = overAtMean(stat, line, perMinute * projectedMinutes);
  const short = overAtMean(stat, line, perMinute * shortMinutes);
  const mixed = (1 - SHORT_NIGHT_WEIGHT) * main + SHORT_NIGHT_WEIGHT * short;
  return Math.min(R1_RATE_PROB_CAP, Math.max(0.001, mixed));
}

/**
 * Projected starter with a top-10% per-minute rate and minutes that are capped
 * or still climbing. Next-game minutes are the median of the last three, and
 * any step up is at most 1.5 minutes per game back.
 */
export function assessR1Rate(input: {
  playerId: string;
  playerName: string;
  position?: string;
  teamId?: string;
  logs: PlayerGameLog[];
  projectedStarter: boolean;
  peers: R1Peer[];
}): R1RateAssessment | null {
  if (!input.projectedStarter) return null;
  const recent = played(input.logs).slice(0, 3);
  if (recent.length < 3) return null;
  const minuteSamples = recent.map((game) => game.minutes);
  const minuteMedian = median(minuteSamples);
  const newest = minuteSamples[0]!;
  const stretch = returnStretch(input.logs, teamSchedule(input.teamId, input.peers));
  const older = played(input.logs).slice(3, 13);
  const normal = older.length >= 3 ? median(older.map((game) => game.minutes)) : null;
  const belowNormal = normal != null && minuteMedian + 4 <= normal;
  const rising = minutesAreRising(recent);
  if (!stretch && !belowNormal && !rising) return null;

  let projected = minuteMedian;
  if (stretch) {
    const stepped = stretch.firstMinutes + STEP_PER_GAME * stretch.playedBack;
    projected = Math.min(minuteMedian, stepped, newest + STEP_PER_GAME);
  } else if (belowNormal) {
    projected = Math.min(minuteMedian, newest + STEP_PER_GAME);
  } else if (rising) {
    projected = Math.min(newest + STEP_PER_GAME, minuteMedian + STEP_PER_GAME);
  }
  if (!(projected > 0)) return null;

  const bucket = positionBucket(input.position);
  const label = positionLabel(input.position);
  const peerPool = input.peers.filter(
    (peer) => peer.id !== input.playerId && positionBucket(peer.position) === bucket
  );
  const stats: R1RateStatRow[] = [];
  for (const stat of ["pts", "reb", "ast", "3pm"] as const) {
    const raw = perMinute(recent, stat);
    const peerRates = peerPool
      .map((peer) => {
        const games = played(peer.logs).slice(0, 3);
        if (games.length < 3) return null;
        return perMinute(games, stat);
      })
      .filter((rate): rate is number => rate != null);
    if (peerRates.length + 1 < MIN_PEER_SAMPLE) continue;
    const better = peerRates.filter((rate) => rate > raw + 1e-9).length;
    const rank = better + 1;
    const pct = (100 * rank) / (peerRates.length + 1);
    const topPercent: 5 | 10 | null = pct <= 5 ? 5 : pct <= 10 ? 10 : null;
    if (!topPercent) continue;
    const positionRate = median(peerRates);
    const weight = recent.length / (recent.length + SAMPLE_SHRINK_K);
    const shrunkRate = weight * raw + (1 - weight) * positionRate;
    stats.push({ stat, perMinute: raw, topPercent, shrunkRate, positionLabel: label });
  }
  if (!stats.length) return null;

  const gamesBack = stretch ? stretch.playedBack + 1 : null;
  const minutesCap = Math.round(minuteMedian);
  const projectedShown = Math.round(projected);
  const evidence = (stat: R1RateStat) => {
    const row = stats.find((item) => item.stat === stat);
    if (!row) return "";
    const back = gamesBack != null ? `, game ${gamesBack} back` : rising ? ", minutes rising" : "";
    return `Per-minute: ${playerLastName(input.playerName)} ${row.perMinute.toFixed(2)} ${stat}/min (top ${row.topPercent}% of ${row.positionLabel}) on a ${minutesCap}-min cap${back}, projected ${projectedShown} min`;
  };
  return {
    projectedMinutes: projected,
    minutesCap,
    gamesBack,
    stats,
    evidence,
  };
}
