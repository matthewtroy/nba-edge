import type { PlayerGameLog } from "./types.js";
import { detectSuspectStats, stampSuspectStatsOnLog } from "./game-log-suspect.js";

/** Estimate pts from FGA/FTA/threes when boxscore row has minutes but pts missing. */
export function repairPtsFromShotVolume(log: PlayerGameLog): PlayerGameLog | null {
  if (!detectSuspectStats(log).includes("pts")) return null;
  const fga = log.fga ?? 0;
  const fta = log.fta ?? 0;
  if (log.minutes < 15 || fga + fta < 3) return null;
  const threes = log.threes ?? 0;
  const fg2a = Math.max(0, fga - threes);
  const est = Math.round(fg2a * 0.48 * 2 + threes * 3 + fta * 0.78);
  if (est < 4) return null;
  const next = stampSuspectStatsOnLog({
    ...log,
    pts: est,
    suspectStats: (log.suspectStats ?? []).filter((s) => s !== "pts"),
  });
  if (detectSuspectStats(next).includes("pts")) return null;
  return next;
}