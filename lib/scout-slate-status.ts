import type { SlateGame } from "./types.js";

export function isFinalSlateGame(status: string): boolean {
  const s = status.toLowerCase();
  return s.includes("final") || s === "post";
}

export function slateLastTipMs(slate: SlateGame[]): number | null {
  const times = slate.map((g) => Date.parse(g.startTime)).filter(Number.isFinite);
  if (!times.length) return null;
  return Math.max(...times);
}

export function slateAllFinal(slate: SlateGame[]): boolean {
  return slate.length > 0 && slate.every((g) => isFinalSlateGame(g.status));
}