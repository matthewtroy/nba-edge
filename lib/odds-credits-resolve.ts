/** Prefer live Odds API header over a stale Supabase budget row. */

export const DEFAULT_ODDS_MONTHLY_LIMIT = 20_000;

export function effectiveCreditsRemaining(
  apiRemaining: number | undefined,
  storedRemaining: number | undefined
): number | undefined {
  if (apiRemaining == null && storedRemaining == null) return undefined;
  if (apiRemaining == null) return storedRemaining;
  if (storedRemaining == null) return apiRemaining;
  return Math.max(apiRemaining, storedRemaining);
}