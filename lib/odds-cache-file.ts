export interface SlateOddsSnapshot {
  lastPulled: string;
  oddsMap: Record<string, { price: number; bookie: string }>;
  allOddsMap?: Record<string, Record<string, number>>;
  pulledGameIds?: string[];
}

export interface OddsCacheFile {
  lastPulled?: string;
  /** From the Odds API `x-requests-remaining` response header. */
  creditsRemaining?: number;
  /** When `creditsRemaining` was last read from that header. */
  creditsRemainingAt?: string;
  pullSlotsToday?: string[];
  oddsMap?: Record<string, { price: number; bookie: string }>;
  lastScheduled9pmSlate?: string;
  bySlateDate?: Record<string, SlateOddsSnapshot>;
  /** Games noted at the official publish build that still need a player-prop pull. */
  missingPropGames?: MissingPropGame[];
}

export interface MissingPropGame {
  slateDate: string;
  gameId: string;
  tip: string;
  away: string;
  home: string;
}
/**
 * Publish / missed-publish ticks price from per-slate snapshots; drop the legacy global map in memory.
 */
export function compactOddsCacheForPublishRun(cache: OddsCacheFile): boolean {
  const bySlate = cache.bySlateDate ?? {};
  if (!Object.keys(bySlate).length) return false;
  if (!cache.oddsMap || !Object.keys(cache.oddsMap).length) return false;
  cache.oddsMap = {};
  return true;
}

export function oddsCreditsLogLine(cache: OddsCacheFile): string {
  if (cache.creditsRemaining == null) return "odds credits: unknown (no Odds API response recorded)";
  const at = cache.creditsRemainingAt ?? cache.lastPulled;
  return `odds credits: ${cache.creditsRemaining} remaining (Odds API x-requests-remaining${at ? `, read ${at}` : ""})`;
}
