import fs from "fs";
import path from "path";
import type { OddsCacheFile } from "./odds-cache-file.js";
import {
  emptyScoutMeta,
  migrateScoutMetaFields,
  SCOUT_META_FILE,
  type ScoutMetaFile,
} from "./scout-budget-ui.js";

export type { ScoutMetaFile } from "./scout-budget-ui.js";
export {
  emptyScoutMeta,
  migrateScoutMetaFields,
  pullSlotsForSydneyDay,
  pullSlotsForTargetSlate,
  recordScoutPull,
  recordScoutPropsProbe,
  scoutBudgetAllowsPull,
  SCOUT_API_CREDITS_FLOOR,
  SCOUT_EST_CREDITS_PER_PULL,
  SCOUT_EST_CREDITS_PER_PROBE,
  SCOUT_FIRST_PULL_SLOT,
  SCOUT_MAX_PULLS_PER_SYDNEY_DAY,
  SCOUT_META_FILE,
  SCOUT_MONTHLY_CAP_CREDITS,
  scoutCreditsLogLine,
  scoutGuardsBlock,
  scoutPropsProbeDue,
  scoutPullSlotForTick,
  shouldRunScoutThisTick,
} from "./scout-budget-ui.js";

export function loadScoutMeta(dataRoot: string): ScoutMetaFile {
  const p = path.join(dataRoot, SCOUT_META_FILE);
  if (!fs.existsSync(p)) return emptyScoutMeta(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as ScoutMetaFile;
    if (raw?.version === 1) return migrateScoutMetaFields(raw);
  } catch {
    /* corrupt */
  }
  return emptyScoutMeta(new Date());
}

export function writeScoutMeta(dataRoot: string, meta: ScoutMetaFile): void {
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.writeFileSync(path.join(dataRoot, SCOUT_META_FILE), `${JSON.stringify(meta, null, 2)}\n`);
}

export function readOddsCacheCreditsRemaining(dataRoot: string): number | undefined {
  const p = path.join(dataRoot, "odds-cache.json");
  if (!fs.existsSync(p)) return undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as OddsCacheFile;
    return raw?.creditsRemaining;
  } catch {
    return undefined;
  }
}