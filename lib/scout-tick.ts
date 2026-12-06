import {
  scoutGuardsBlock,
  scoutPropsProbeDue,
  shouldRunScoutThisTick,
  scoutPullSlotForTick,
  type ScoutMetaFile,
} from "./scout-budget.js";
import { isScoutWindowOpen } from "./scout-window.js";
import type { SlateGame } from "./types.js";

export type ScoutPipelineEnv = {
  scoutMode: boolean;
  publishNowProbeOnly: boolean;
  fromLive: boolean;
  skipOddsEnv: boolean;
  scheduled950: boolean;
  publishNow: boolean;
  apiKey?: string;
};

/** When scout mode is on but odds/scout work is gated off by env flags. */
export function scoutPipelineEnvBlock(env: ScoutPipelineEnv): string | null {
  if (!env.scoutMode) return null;
  if (env.publishNowProbeOnly) return "publish_now probe-only";
  if (env.fromLive) return "from-live";
  if (env.skipOddsEnv) return "skip odds";
  if (env.scheduled950) return "scheduled publish";
  if (env.publishNow) return "publish now";
  return null;
}

export type ScoutOddsPlan = {
  priorSlate: SlateGame[];
  targetSlateDate: string | null;
  windowOpen: boolean;
  propsProbeDue: boolean;
  scoutPullDue: boolean;
  pullSlot: string | null;
};

export function planScoutOddsTick(
  now: Date,
  meta: ScoutMetaFile,
  priorSlate: SlateGame[],
  targetSlateDate: string | null | undefined,
  apiCreditsRemaining: number | undefined,
  propsPosted: boolean
): ScoutOddsPlan {
  const windowOpen = isScoutWindowOpen(now, priorSlate);
  const target = targetSlateDate ?? null;
  const propsProbeDue =
    target != null &&
    scoutPropsProbeDue(meta, now, target, windowOpen, propsPosted);
  const scoutPullDue =
    target != null &&
    shouldRunScoutThisTick(meta, now, {
      targetSlateDate: target,
      priorSlate,
      windowOpen,
      apiCreditsRemaining,
      propsPosted,
    });
  const pullSlot =
    target != null && scoutPullDue
      ? scoutPullSlotForTick(meta, now, target, priorSlate) ?? "first"
      : null;
  return {
    priorSlate,
    targetSlateDate: target,
    windowOpen,
    propsProbeDue,
    scoutPullDue,
    pullSlot,
  };
}

export function scoutOddsDeclineReason(
  plan: ScoutOddsPlan,
  meta: ScoutMetaFile,
  now: Date,
  apiCreditsRemaining: number | undefined,
  apiKey?: string
): string {
  if (!plan.priorSlate.length) return "prior slate empty";
  if (!plan.windowOpen) return "scout window closed";
  if (!plan.targetSlateDate) return "no target slate";
  if (!apiKey) return "no ODDS_API_KEY";
  const guard = scoutGuardsBlock(meta, now, plan.targetSlateDate, apiCreditsRemaining);
  if (guard) return guard;
  if (!plan.propsProbeDue && !plan.scoutPullDue) {
    if (meta.propsPostedForTarget !== true && !plan.propsProbeDue) {
      return "props not posted";
    }
    return "not scheduled slot";
  }
  return "no scout action";
}

export function scoutPullTriggerFromPlan(plan: ScoutOddsPlan): "scout" | null {
  return plan.scoutPullDue ? "scout" : null;
}