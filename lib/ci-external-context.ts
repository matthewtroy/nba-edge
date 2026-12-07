import path from "node:path";
import { loadDataIndexFile } from "./index-guard.js";
import { loadOfficialCard } from "./official-card.js";
import {
  loadPersistedSlate,
  nextSlateCandidateYmds,
  pipelineSydneyDates,
} from "./slate-retention.js";
import { resolveScoutPriorSlateGames } from "./scout-slate.js";
import {
  loadScoutMeta,
  readOddsCacheCreditsRemaining,
  shouldRunScoutThisTick,
  scoutPropsProbeDue,
} from "./scout-budget.js";
import { isScoutWindowOpen, scoutWindowOpenAt } from "./scout-window.js";
import type { ExternalTickContext } from "./ci-external-tick.js";
import { stuckRolloverPipelineReason } from "./next-slate-rollover-alerts.js";

/** Read data branch checkout for external tick mode (no network). */
export function loadExternalTickContext(dataRoot: string, now = new Date()): ExternalTickContext {
  const index = loadDataIndexFile(dataRoot);
  const priorSlateEarly = resolveScoutPriorSlateGames(dataRoot, [], now);
  const stuckRolloverReason = stuckRolloverPipelineReason({
    now,
    dataRoot,
    index,
    priorSlate: priorSlateEarly,
  });
  const next = index?.nextSlateDate ?? undefined;
  let nextSlateMissingOfficial = false;
  if (next) {
    const official = loadOfficialCard(path.join(dataRoot, next));
    nextSlateMissingOfficial = !official?.publishedAt;
  }

  const { todayYmd } = pipelineSydneyDates(now);
  const priorSlate = priorSlateEarly;
  let targetSlateDate = next;
  if (!targetSlateDate) {
    for (const ymd of nextSlateCandidateYmds(now)) {
      if (loadPersistedSlate(dataRoot, ymd).length) {
        targetSlateDate = ymd;
        break;
      }
    }
  }

  const scoutMeta = loadScoutMeta(dataRoot);
  const apiRemaining = readOddsCacheCreditsRemaining(dataRoot);
  const windowOpen = isScoutWindowOpen(now, priorSlate);
  const openAt = scoutWindowOpenAt(priorSlate, now);
  const propsPosted = scoutMeta.propsPostedForTarget === true;

  const scoutTickOk =
    windowOpen &&
    targetSlateDate != null &&
    (shouldRunScoutThisTick(scoutMeta, now, {
      targetSlateDate,
      priorSlate,
      windowOpen,
      apiCreditsRemaining: apiRemaining,
      propsPosted,
    }) ||
      scoutPropsProbeDue(scoutMeta, now, targetSlateDate, windowOpen, propsPosted));

  return {
    dataRoot,
    nextSlateMissingOfficial,
    scoutBudgetOk: windowOpen && scoutTickOk,
    priorSlate,
    priorSlateTipDate: todayYmd,
    targetSlateDate,
    scoutWindowOpenAt: windowOpen ? openAt.toISOString() : undefined,
    stuckRolloverPipeline: stuckRolloverReason != null,
    stuckRolloverReason: stuckRolloverReason ?? undefined,
  };
}