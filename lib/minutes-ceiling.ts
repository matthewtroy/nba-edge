import type { PlayerGameLog } from "./types.js";
import { positionOverlapWeight } from "./minutes-position.js";

const ABSOLUTE_CAP = 40;

export function seasonMaxMinutes(logs: PlayerGameLog[]): number {
  const played = logs.filter((g) => g.minutes >= 1).slice(0, 30);
  return played.length ? Math.max(...played.map((g) => g.minutes)) : 32;
}

export function percentile90Minutes(logs: PlayerGameLog[]): number {
  const played = logs
    .filter((g) => g.minutes >= 1)
    .slice(0, 30)
    .map((g) => g.minutes)
    .sort((a, b) => a - b);
  if (!played.length) return 32;
  const idx = Math.floor(0.9 * Math.max(0, played.length - 1));
  return played[idx]!;
}

/** Forecast cap: min(season max + 2, 40); soft = p90 + 4 unless 2+ outs at same bucket. */
export function forecastMinuteCeiling(
  logs: PlayerGameLog[],
  sameBucketOutCount: number
): number {
  const played = logs.filter((g) => g.minutes >= 1).slice(0, 30);
  // Thin sample (e.g. long-absence return): allow up to 26 so ramp band is reachable.
  if (played.length < 3) {
    return Math.min(ABSOLUTE_CAP, Math.max(26, seasonMaxMinutes(logs) + 2));
  }
  const hard = Math.min(seasonMaxMinutes(logs) + 2, ABSOLUTE_CAP);
  const soft = Math.min(percentile90Minutes(logs) + 4, hard);
  return sameBucketOutCount >= 2 ? hard : soft;
}

export function spillMinutesToPeers(input: {
  spill: number;
  position: string;
  absentPosition: string;
  peers: {
    playerId: string;
    position: string;
    forecastMinutes: number;
    baselineMinutes: number;
    logs: PlayerGameLog[];
    sameBucketOutCount: number;
  }[];
}): Map<string, number> {
  const out = new Map<string, number>();
  if (input.spill < 0.05) return out;
  const pool = input.peers
    .map((p) => {
      const w = positionOverlapWeight(p.position, input.absentPosition);
      const ceiling = forecastMinuteCeiling(p.logs, p.sameBucketOutCount);
      const head = Math.max(0, ceiling - p.forecastMinutes);
      return { id: p.playerId, weight: w * (p.baselineMinutes + head), head };
    })
    .filter((p) => p.weight > 0 && p.head > 0.05);
  const sum = pool.reduce((s, p) => s + p.weight, 0);
  if (sum < 1e-6) return out;
  let left = input.spill;
  for (const p of pool) {
    const add = Math.min(left, (input.spill * p.weight) / sum, p.head);
    if (add > 0.01) {
      out.set(p.id, (out.get(p.id) ?? 0) + add);
      left -= add;
    }
  }
  return out;
}