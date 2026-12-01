import type { PlayerGameLog } from "./types.js";
import type { PlayerTrackingDay } from "./player-tracking-cache-types.js";

export function shotVolumeReason(tr: PlayerTrackingDay): string | undefined {
  const { fgaLast5PerGame: l5, fgaSeasonPerGame: season } = tr;
  if (l5 == null || season == null || season <= 0) return undefined;
  if (l5 < season * 1.15) return undefined;
  return `More shots: ${l5.toFixed(1)} FGA last 5 (${season.toFixed(1)} season)`;
}

export function threesVolumeFromLogs(logs: PlayerGameLog[]): string | undefined {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const withFg3a = sorted.filter((g) => g.fg3a != null);
  if (withFg3a.length < 5) return undefined;
  const l5Games = withFg3a.slice(0, 5);
  if (l5Games.length < 5) return undefined;
  const l5 = l5Games.reduce((s, g) => s + (g.fg3a ?? 0), 0) / 5;
  const season = withFg3a.reduce((s, g) => s + (g.fg3a ?? 0), 0) / withFg3a.length;
  if (season <= 0 || l5 < season * 1.15) return undefined;
  return `More 3s: ${l5.toFixed(1)} 3PA last 5 (${season.toFixed(1)} season)`;
}

export function potentialAstReason(tr: PlayerTrackingDay): string | undefined {
  if (tr.potentialAst == null) return undefined;
  return `${tr.potentialAst.toFixed(1)} potential ast (L10)`;
}