import type { PlayerGameLog } from "./types.js";

export interface H2hMeetingSummary {
  playerId: string;
  opponentTeamId: string;
  meetings: number;
  /** ISO dates, newest first */
  dates: string[];
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  threesAvg: number;
  cachedAt: string;
}

export type H2hCacheFile = Record<string, H2hMeetingSummary>;

export interface H2hSeasonLogRow {
  playerId: string;
  season: number;
  fetchedAt: string;
  logs: PlayerGameLog[];
}

export type H2hSeasonLogCacheFile = Record<string, H2hSeasonLogRow>;