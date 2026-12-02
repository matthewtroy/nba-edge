import fs from "fs";
import path from "path";
import { slateDataDir } from "./data-index.js";
import { loadDataIndexFile } from "./index-guard.js";
import type { SlateGame } from "./types.js";

const HORIZON_MS = 48 * 60 * 60 * 1000;
const LOOKBACK_MS = 3 * 60 * 60 * 1000;

/** Slate games from restored public/data (no live scoreboard) — used when injury lock is busy. */
export function loadSlateGamesFromData(dataRoot: string, now: Date): SlateGame[] {
  const index = loadDataIndexFile(dataRoot);
  const dateKeys = new Set<string>();
  if (index?.defaultDate) dateKeys.add(index.defaultDate);
  if (index?.nextSlateDate) dateKeys.add(index.nextSlateDate);
  for (const d of index?.dates ?? []) dateKeys.add(d.date);

  const min = now.getTime() - LOOKBACK_MS;
  const max = now.getTime() + HORIZON_MS;
  const byId = new Map<string, SlateGame>();

  for (const ymd of dateKeys) {
    const slatePath = path.join(slateDataDir(dataRoot, ymd), "slate.json");
    if (!fs.existsSync(slatePath)) continue;
    let games: SlateGame[];
    try {
      games = JSON.parse(fs.readFileSync(slatePath, "utf8")) as SlateGame[];
    } catch {
      continue;
    }
    for (const g of games) {
      const t = Date.parse(g.startTime);
      if (!Number.isFinite(t) || t < min || t > max) continue;
      byId.set(g.id, g);
    }
  }
  return [...byId.values()];
}