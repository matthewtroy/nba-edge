import type { PickLeg, HistoryJson, HistoryLeg, CalibrationBucket } from "./types.js";
import { coalescePts } from "./types.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";

export type MilestoneBox = {
  minutes: number;
  pts: number | null;
  reb: number;
  ast: number;
  threes: number;
  stl?: number;
  blk?: number;
  q1?: { pts: number; reb: number; ast: number };
};

export function milestoneStatCount(box: MilestoneBox): number {
  const cats = [coalescePts(box.pts), box.reb, box.ast, box.stl ?? 0, box.blk ?? 0];
  return cats.filter((v) => v >= 10).length;
}

export function milestoneStatLine(box: MilestoneBox): string {
  const parts: string[] = [];
  const pts = coalescePts(box.pts);
  if (pts >= 10) parts.push(`${pts} pts`);
  if (box.reb >= 10) parts.push(`${box.reb} reb`);
  if (box.ast >= 10) parts.push(`${box.ast} ast`);
  if ((box.stl ?? 0) >= 10) parts.push(`${box.stl} stl`);
  if ((box.blk ?? 0) >= 10) parts.push(`${box.blk} blk`);
  return parts.join(" / ") || `${pts} pts / ${box.reb} reb / ${box.ast} ast`;
}

export function milestoneRequiredCount(market: string): number | null {
  if (market === "dd") return 2;
  if (market === "td") return 3;
  return null;
}

export function isMilestoneMarket(market: string): market is "dd" | "td" {
  return market === "dd" || market === "td";
}

function q1StatValue(box: MilestoneBox, market: "q1pts" | "q1reb" | "q1ast"): number | null {
  if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return null;
  if (!box.q1) return null;
  if (market === "q1pts") return box.q1.pts;
  if (market === "q1reb") return box.q1.reb;
  return box.q1.ast;
}

export function gradeLegFromBox(
  leg: PickLeg,
  box: MilestoneBox
): "hit" | "miss" | "void" {
  if (box.minutes <= 0) return "void";
  let val: number | null = 0;
  switch (leg.market) {
    case "pts":
      if (box.pts == null) return "void";
      val = coalescePts(box.pts);
      break;
    case "reb":
      val = box.reb;
      break;
    case "ast":
      val = box.ast;
      break;
    case "3pm":
      val = box.threes;
      break;
    case "q1pts":
    case "q1reb":
    case "q1ast": {
      const q1v = q1StatValue(box, leg.market);
      if (q1v == null) return "void";
      val = q1v;
      break;
    }
    case "dd": {
      return milestoneStatCount(box) >= 2 ? "hit" : "miss";
    }
    case "td":
      return milestoneStatCount(box) >= 3 ? "hit" : "miss";
    default:
      return "miss";
  }
  if (val == null) return "void";
  return val >= leg.line ? "hit" : "miss";
}

export function computeCalibration(legs: HistoryLeg[]): CalibrationBucket[] {
  const buckets = [
    { range: "50-60%", lo: 0.5, hi: 0.6 },
    { range: "60-70%", lo: 0.6, hi: 0.7 },
    { range: "70-80%", lo: 0.7, hi: 0.8 },
    { range: "80-90%", lo: 0.8, hi: 0.9 },
  ];
  return buckets.map(({ range, lo, hi }) => {
    const inBucket = legs.filter(
      (l) => l.result && l.result !== "void" && l.probability >= lo && l.probability < hi
    );
    const hits = inBucket.filter((l) => l.result === "hit").length;
    const actual = inBucket.length ? hits / inBucket.length : 0;
    const expected = (lo + hi) / 2;
    return { range, expected, actual, count: inBucket.length };
  });
}

export function emptyHistory(): HistoryJson {
  return { legs: [], multis: [], calibration: [] };
}