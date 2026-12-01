import fs from "fs";
import path from "path";
import { loadDataIndexFile } from "./index-guard.js";
import { loadOfficialCard } from "./official-card.js";
import { loadScoutMeta, shouldRunScoutThisTick } from "./scout-budget.js";
import { scoutWindowMinutesLeft, scoutWindowOpenAtSydney, isScoutWindowSydney } from "./scout-window.js";
import type { ExternalTickContext } from "./ci-external-tick.js";

/** Read data branch checkout for external tick mode (no network). */
export function loadExternalTickContext(dataRoot: string, now = new Date()): ExternalTickContext {
  const index = loadDataIndexFile(dataRoot);
  const next = index?.nextSlateDate ?? undefined;
  let nextSlateMissingOfficial = false;
  if (next) {
    const official = loadOfficialCard(path.join(dataRoot, next));
    nextSlateMissingOfficial = !official?.publishedAt;
  }
  const scoutMeta = loadScoutMeta(dataRoot);
  const openAt = scoutWindowOpenAtSydney(now);
  const scoutBudgetOk =
    isScoutWindowSydney(now, openAt) &&
    shouldRunScoutThisTick(scoutMeta, now, scoutWindowMinutesLeft(now));
  return { nextSlateMissingOfficial, scoutBudgetOk };
}