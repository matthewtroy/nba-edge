export interface PlayerTrackingDay {
  playerId: string;
  playerName: string;
  /** Per-game potential assists (L10 window when from NBA). */
  potentialAst?: number;
  potentialReb?: number;
  fgaLast5PerGame?: number;
  fgaSeasonPerGame?: number;
  fgaPerMinL10?: number;
  source: "nba" | "espn";
  cachedAt: string;
}

export interface TrackingCacheFile {
  slateDate: string;
  nbaStatus: "ok" | "blocked";
  players: Record<string, PlayerTrackingDay>;
}