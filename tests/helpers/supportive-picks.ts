import type { PickLeg } from "../../lib/types";
import { legHasSupportiveReason } from "../../lib/picks-supportive-filter";
import { PLAYBOOK_TAG_PREFIX, playbookPlayFromLeg } from "../../lib/playbook/apply";

export function ensurePlaybookBuilderPick(leg: PickLeg): PickLeg {
  if (playbookPlayFromLeg(leg)) return leg;
  return { ...leg, tags: [...(leg.tags ?? []), `${PLAYBOOK_TAG_PREFIX}R7`] };
}

/** Test helper: supportive reason + playbook tag for card builder gates. */
export function ensureSupportivePicks(picks: PickLeg[]): PickLeg[] {
  return picks.map((p) => {
    let leg = ensurePlaybookBuilderPick(p);
    if (leg.market.startsWith("q1") || legHasSupportiveReason(leg)) return leg;
    return {
      ...leg,
      recentTenVsLine: leg.recentTenVsLine ?? (Array(10).fill("hit") as PickLeg["recentTenVsLine"]),
      reasons: [
        ...(leg.reasons ?? []),
        { type: "form" as const, text: "7/10 at this line" },
      ],
    };
  });
}