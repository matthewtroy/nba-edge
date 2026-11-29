import { resolveCanonBookie } from "./bookie-totals.js";
import { AU_BOOKMAKERS } from "./types.js";

const SHORT_BY_LOWER: Record<string, string> = {
  sportsbet: "Sportsbet",
  "sports bet (au)": "Sportsbet",
  tab: "TAB",
  tabtouch: "TABtouch",
  ladbrokes: "Ladbrokes",
  neds: "Neds",
  pointsbet: "PointsBet",
  "pointsbet (au)": "PointsBet",
  unibet: "Unibet",
  betr: "Betr",
  picklebet: "Picklebet",
  "picklebet (au)": "Picklebet",
  "bet right": "Bet Right",
  bet365: "bet365",
  "dabble au": "Dabble",
  dabble: "Dabble",
};

/** Shared short label for UI (feeds may use SportsBet, PointsBet (AU), Dabble AU, etc.). */
export function bookieShortDisplayName(bookie: string): string {
  const trimmed = bookie.trim();
  if (!trimmed) return bookie;
  const lower = trimmed.toLowerCase();
  if (SHORT_BY_LOWER[lower]) return SHORT_BY_LOWER[lower];
  const canon = resolveCanonBookie(trimmed);
  if (canon) return canon;
  return trimmed;
}

const EXTRA_TIE_ORDER = ["Dabble"] as const;

/** Stable key for tie-breaking (canonical AU name or short extra feed name). */
export function bookieTieKey(raw: string): string {
  return resolveCanonBookie(raw) ?? bookieShortDisplayName(raw);
}

export function bookieTieRank(key: string): number {
  const idx = (AU_BOOKMAKERS as readonly string[]).indexOf(key);
  if (idx >= 0) return idx;
  const extra = EXTRA_TIE_ORDER.indexOf(key as (typeof EXTRA_TIE_ORDER)[number]);
  if (extra >= 0) return AU_BOOKMAKERS.length + extra;
  return AU_BOOKMAKERS.length + EXTRA_TIE_ORDER.length;
}