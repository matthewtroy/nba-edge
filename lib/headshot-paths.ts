export const HEADSHOTS_SUBDIR = "headshots";
export const HEADSHOT_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;

/** Relative to site `data/` root (no leading slash). */
export function selfHostedHeadshotRelPath(playerId: string): string {
  return `${HEADSHOTS_SUBDIR}/${playerId}.png`;
}