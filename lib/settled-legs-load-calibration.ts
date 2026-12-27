import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "./game-log-cache.js";
import {
  settledLegDedupeKey,
  type SettledLegRecord,
} from "./settled-leg-record.js";
import {
  listAllSlateFoldersOnDataRef,
  resolveDataGitRef,
  restorePersistedDataFromBranch,
} from "./restore-data-branch.js";
import { collectSettledLegsFromPicks } from "../scripts/backfill-settled-legs.js";

/** Last slate in the committed settled-legs store on origin/data. */
export const STORED_SETTLED_LEGS_TO = "2026-12-12";
const DEFAULT_FROM = "2026-11-25";
const HOLDOUT_FROM = "2026-12-15";

function readSettledLegsJsonl(dataRoot: string): SettledLegRecord[] | null {
  const dir = path.join(dataRoot, "settled-legs");
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .sort();
  if (!files.length) return null;
  const legs: SettledLegRecord[] = [];
  for (const f of files) {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      legs.push(JSON.parse(line) as SettledLegRecord);
    }
  }
  return legs.length ? legs : null;
}

function mergeDedupedLegs(parts: SettledLegRecord[][]): SettledLegRecord[] {
  const keys = new Set<string>();
  const out: SettledLegRecord[] = [];
  for (const part of parts) {
    for (const row of part) {
      const key = settledLegDedupeKey(row);
      if (keys.has(key)) continue;
      keys.add(key);
      out.push(row);
    }
  }
  return out;
}

/**
 * Full priced-leg pool: stored month jsonl through {@link STORED_SETTLED_LEGS_TO}
 * when present, else pick-derived backfill for that window; plus any slate picks
 * from {@link HOLDOUT_FROM} onward for holdout evaluation (not used in fit).
 */
export function loadSettledLegsForCalibration(rootDir: string): {
  legs: SettledLegRecord[];
  dataRef: string | null;
  slateDates: string[];
  storedLegCount: number;
  holdoutExtensionCount: number;
} {
  restorePersistedDataFromBranch(rootDir);
  const dataRef = resolveDataGitRef(rootDir);
  const dataRoot = path.join(rootDir, "public/data");
  const cachePath = path.join(dataRoot, "game-log-cache.json");
  if (!fs.existsSync(cachePath)) {
    throw new Error(
      `Missing ${cachePath} after restore from data branch (need public/data/game-log-cache.json on origin/data).`
    );
  }
  const cache = JSON.parse(fs.readFileSync(cachePath, "utf8")) as GameLogCacheFile;
  const allSlates = (dataRef
    ? listAllSlateFoldersOnDataRef(rootDir, dataRef)
    : fs
        .readdirSync(dataRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
        .map((d) => d.name)
        .sort()
  ).filter(Boolean);
  if (!allSlates.length) {
    throw new Error(
      "No dated slate folders on origin/data (expected public/data/YYYY-MM-DD/picks.json)."
    );
  }

  let stored = readSettledLegsJsonl(dataRoot);
  if (!stored || stored.length < 5_000) {
    stored = collectSettledLegsFromPicks({
      cache,
      dataRef,
      from: DEFAULT_FROM,
      to: STORED_SETTLED_LEGS_TO,
    }).legs;
  }

  const maxSlate = allSlates[allSlates.length - 1]!;
  let holdoutExtension: SettledLegRecord[] = [];
  if (maxSlate >= HOLDOUT_FROM) {
    holdoutExtension = collectSettledLegsFromPicks({
      cache,
      dataRef,
      from: HOLDOUT_FROM,
      to: maxSlate,
    }).legs;
  }

  const legs = mergeDedupedLegs([stored, holdoutExtension]);
  const slateDates = [...new Set(legs.map((l) => l.slateDate))].sort();
  return {
    legs,
    dataRef,
    slateDates,
    storedLegCount: stored.length,
    holdoutExtensionCount: holdoutExtension.length,
  };
}