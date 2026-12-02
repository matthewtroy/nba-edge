import type { InjuryEntry, PickLeg } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { classifyLegAngleFirst, type AngleFirstContext } from "./angle-first-official.js";
import { BOOKIE_DISAGREEMENT_TAG } from "./leg-rules/bookie-disagreement.js";

export type AngleFamilyId = string;

function playFamily(play: PlaybookPlayId, engine: boolean): AngleFamilyId {
  if (play === "R6") return "returning_fade";
  if (play === "R7") return "opp_absence";
  if (play === "R1" || play === "R2" || play === "R3" || play === "R4") {
    return engine ? `abs_engine_${play}` : `abs_legacy_${play}`;
  }
  return `playbook_${play}`;
}

/** Lighter labels for unscored pool legs (no full angle graph). */
export function angleFamiliesBaseline(
  leg: PickLeg,
  impliedFromPrice: number
): AngleFamilyId[] {
  const out: AngleFamilyId[] = [`stat_${leg.market.replace(/^q1/, "q1_")}`];
  if (leg.tags.includes(BOOKIE_DISAGREEMENT_TAG) || leg.tags.includes("Bookie disagreement")) {
    out.push("price_disagreement");
  }
  if (leg.tags.includes("Value")) out.push("price_value_tag");
  if (impliedFromPrice > 0 && leg.probability - impliedFromPrice >= 0.03) {
    out.push("line_gap_model");
  }
  return out;
}

/** All angle family labels that apply to a leg (incl. weak / noisy tags). */
export function angleFamiliesForLeg(input: {
  leg: PickLeg;
  ctx: AngleFirstContext;
  engineTagged: boolean;
  impliedFromPrice: number;
}): AngleFamilyId[] {
  const play = playbookPlayFromLeg(input.leg);
  if (!play) return angleFamiliesBaseline(input.leg, input.impliedFromPrice);

  const out = new Set<AngleFamilyId>();
  out.add(playFamily(play, input.engineTagged));

  const cls = classifyLegAngleFirst(input.leg, input.ctx);
  for (const a of cls.angles) {
    const k = a.kind.toUpperCase();
    if (k === "ABSENCE") out.add("volume_absence");
    if (k === "ROLE") out.add("volume_role");
    if (k === "MATCHUP") out.add("context_matchup");
  }
  if (cls.peckingBlocked) out.add("context_pecking_block");

  const reasons = input.leg.reasons ?? [];
  for (const r of reasons) {
    const t = typeof r === "string" ? r : r.text;
    if (/pace|tempo/i.test(t)) out.add("context_pace");
    if (/tracking|fga|volume|usage|shots/i.test(t)) out.add("volume_tracking");
    if (/rank|allowing/i.test(t)) out.add("context_rank");
    if (/hit|at this line|\/\d+/i.test(t)) out.add("form_hit_rate");
  }
  if (input.leg.tags.includes(BOOKIE_DISAGREEMENT_TAG) || input.leg.tags.includes("Bookie disagreement")) {
    out.add("price_disagreement");
  }
  if (input.leg.tags.includes("Value")) out.add("price_value_tag");
  if (input.impliedFromPrice > 0 && input.leg.probability - input.impliedFromPrice >= 0.03) {
    out.add("line_gap_model");
  }
  if (input.leg.returningMostlyWithout) out.add("returning_fade");

  out.add(`stat_${input.leg.market.replace(/^q1/, "q1_")}`);

  const base = [...out];
  if (base.length >= 2) {
    for (let i = 0; i < base.length; i++) {
      for (let j = i + 1; j < Math.min(base.length, i + 3); j++) {
        const combo = [base[i], base[j]].sort().join("+");
        if (combo.length < 80) out.add(`combo_${combo}`);
      }
    }
    if (base.length >= 3) {
      const trio = base.slice(0, 3).sort().join("+");
      out.add(`combo_${trio}`);
    }
  }
  return [...out];
}

/** True when family A's leg keys are a strict subset of B on the same split. */
export function isSubSliceOf(
  aKeys: Set<string>,
  bKeys: Set<string>
): boolean {
  if (aKeys.size >= bKeys.size) return false;
  for (const k of aKeys) {
    if (!bKeys.has(k)) return false;
  }
  return true;
}

export function legPoolKey(leg: PickLeg, date: string): string {
  return `${date}|${leg.id}`;
}