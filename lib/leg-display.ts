import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import type { AngleLegClassification } from "./angle-first-official.js";
import { strongestAngleText } from "./leg-angle.js";
import { PRICE_ONLY_TAG, PRICE_ONLY_ADMIN_NOTE } from "./angle-first-official.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import { STARTER_REPLACED_TAG } from "./leg-rules/starter-replaced.js";
import { BOOKIE_DISAGREEMENT_TAG } from "./leg-rules/bookie-disagreement.js";
import { OPPONENT_SIZE_TAG } from "./leg-rules/opponent-size.js";
import { combineTeammateInjuryReasonForMarket } from "./injury-reason.js";
import { injuryReasonForMarket } from "./injury-reason.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import {
  buildLegReasonLine,
  buildLegReasons,
} from "./leg-reason-builder.js";
import type { PlayerTrackingDay } from "./player-tracking-cache-types.js";
import { normalizeLegReasons, reasonTexts } from "./leg-reason-types.js";
import {
  filterRenderableReasonTexts,
  isNegativeCardReason,
} from "./reason-render-filter.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";

const INTERNAL_LEG_TAGS = new Set([
  "boards shared",
  "Check news",
  "voids if out",
  "former_team",
  "Model capped",
]);

/** Tags shown on leg rows / sheets (model-only tags stay internal). */
export function visibleLegTags(tags: string[]): string[] {
  return tags.filter((t) => !INTERNAL_LEG_TAGS.has(t));
}

export const LEG_ROW_BADGE_WHITELIST = new Set([
  "Projected starter",
  "Confirmed starter",
  "Value",
  "High probability",
  "Former team",
  "Roughie",
  "Blowout risk",
  "Edited",
  "Check price",
  PRICE_ONLY_TAG,
]);

const LEG_ROW_BADGE_ORDER = [
  "Confirmed starter",
  "Projected starter",
  "Value",
  "Check price",
  "High probability",
  "Former team",
  "Roughie",
  "Blowout risk",
  "Edited",
] as const;

/** Badge order after injury: Value → High prob → Former team → Roughie → rest. */
export function sortLegRowBadgeTags(labels: string[]): string[] {
  const rank = (t: string) => {
    const i = LEG_ROW_BADGE_ORDER.indexOf(t as (typeof LEG_ROW_BADGE_ORDER)[number]);
    return i >= 0 ? i : LEG_ROW_BADGE_ORDER.length;
  };
  return [...labels].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Angle / price chip for leg rows, multis, and leg sheet headers. */
export function legAngleRuleChip(
  cls: Pick<AngleLegClassification, "angles" | "priceOnly">
): string {
  const top = strongestAngleText(cls.angles);
  if (top) return top;
  if (cls.priceOnly) return "No angle · price only";
  return "";
}

/** Rule chip from a published leg (playbook tag, injury angle, or price-only). */
export function legRuleChipFromLeg(leg: PickLeg): string {
  if (leg.tags.includes(STARTER_REPLACED_TAG)) return STARTER_REPLACED_TAG;
  const pb = leg.tags.find((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
  if (pb) return `Playbook ${pb.slice(PLAYBOOK_TAG_PREFIX.length)}`;
  if (leg.tags.includes(BOOKIE_DISAGREEMENT_TAG) && leg.tags.includes(OPPONENT_SIZE_TAG)) {
    return `${BOOKIE_DISAGREEMENT_TAG} · ${OPPONENT_SIZE_TAG}`;
  }
  if (leg.tags.includes(OPPONENT_SIZE_TAG)) return OPPONENT_SIZE_TAG;
  if (leg.tags.includes(BOOKIE_DISAGREEMENT_TAG)) return BOOKIE_DISAGREEMENT_TAG;
  const injury = combineTeammateInjuryReasonForMarket(leg.reasons ?? [], leg.market);
  if (injury) return injury;
  const priceOnly =
    leg.tags.includes(PRICE_ONLY_TAG) ||
    leg.adminNotes?.includes(PRICE_ONLY_ADMIN_NOTE) ||
    leg.adminNotes?.some((n) => /angle-first:\s*price only/i.test(n));
  if (priceOnly) return "No angle · price only";
  return "";
}

export function visibleLegReasons(reasons: PickLeg["reasons"]): string[] {
  return filterRenderableReasonTexts(
    reasonTexts(normalizeLegReasons(reasons)).filter(
      (r) => r.toLowerCase() !== "boards shared" && !/voids if out/i.test(r)
    )
  );
}

/** Optional leg-sheet-only downside copy (excluded from card Why rows). */
export function legSheetRiskLines(reasons: PickLeg["reasons"]): string[] {
  return reasonTexts(normalizeLegReasons(reasons)).filter(
    (r) => isNegativeCardReason(r) || /^role risk:/i.test(r.trim())
  );
}

export { buildLegReasonLine, buildLegReasons };

export function mainPlayReasonBeyondRankAvg(leg: PickLeg): boolean {
  return legHasSupportiveReason(leg);
}

/** @deprecated use mainPlayReasonBeyondRankAvg */
export function mainPlayReasonOk(leg: PickLeg): boolean {
  return mainPlayReasonBeyondRankAvg(leg);
}

/** @deprecated use buildLegReasonLine */
export function buildShortLegReason(leg: PickLeg, logs: PlayerGameLog[]): string | undefined {
  return buildLegReasonLine({
    leg,
    logs,
    seedReasons: normalizeLegReasons(leg.reasons ?? []),
  });
}

export function countLegsWithInjuryReason(picks: PickLeg[]): number {
  return picks.filter((l) => injuryReasonForMarket(l.reasons, l.market) != null).length;
}

/** Re-export for legacy imports expecting matchup helpers via buildLegReasonLine input. */
export type BuildLegReasonInput = {
  leg: PickLeg;
  logs: PlayerGameLog[];
  defense?: DefenseRatingsBundle;
  defendingTeamId?: string;
  playerTeamId?: string;
  playerPosition?: string;
  teamName?: string;
  opponentName?: string;
  tracking?: PlayerTrackingDay;
};