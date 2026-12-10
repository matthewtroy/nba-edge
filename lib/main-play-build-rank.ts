import type { PickLeg } from "./types.js";

/** AU build bookie preference between equal angle depth (before combined-price tiebreak). */
export const MAIN_PLAY_BUILD_BOOKIE_ORDER = [
  "Sportsbet",
  "PointsBet",
  "Ladbrokes",
  "Neds",
  "TAB",
  "Betr",
  "Dabble",
] as const;

function mainPlayBookiePreferenceScore(bookie: string): number {
  const idx = MAIN_PLAY_BUILD_BOOKIE_ORDER.indexOf(
    bookie as (typeof MAIN_PLAY_BUILD_BOOKIE_ORDER)[number]
  );
  const rank = idx >= 0 ? idx : MAIN_PLAY_BUILD_BOOKIE_ORDER.length;
  return (MAIN_PLAY_BUILD_BOOKIE_ORDER.length - rank) * 100;
}
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { passesFormGuard } from "./form-guard.js";
import { mainPlayL10Within10pp } from "./main-play-eligibility.js";
import {
  mainPlayAngleLegPriceOk,
  qualifiesPlaybookMainStructural,
} from "./playbook-official-eligibility.js";
import {
  builderRungContextFromAngleFirst,
  passesBuilderRungGates,
  type BuilderRungContext,
} from "./playbook/builder-rung-gates.js";

/** Rank key: angle count, rebound-angle count, preferred bookie, then combined price. */
export function mainPlayBuildBookieRank(
  legs: PickLeg[],
  buildTotal: number,
  bookie?: string
): number {
  const angles = legs.filter((l) => isQualifyingMainPlayAngleLeg(l));
  const angleCount = angles.length;
  const rebAngleCount = angles.filter((l) => l.market === "reb").length;
  const pref =
    bookie != null && bookie.length > 0
      ? mainPlayBookiePreferenceScore(bookie)
      : 0;
  return angleCount * 1_000_000 + rebAngleCount * 1_000 + pref + buildTotal;
}

function angleLegStructuralAtBookie(
  leg: PickLeg,
  bookie: string,
  ctx: BuilderRungContext
): boolean {
  if (!isQualifyingMainPlayAngleLeg(leg)) return false;
  if (!qualifiesPlaybookMainStructural(leg)) return false;
  if (!passesFormGuard(leg)) return false;
  if (!mainPlayL10Within10pp(leg)) return false;
  if (!mainPlayAngleLegPriceOk(leg, bookie)) return false;
  return passesBuilderRungGates(leg, bookie, ctx, { mutateColdNote: false });
}

/** Distinct teams with a Main Play angle leg priced at this bookie (for pre-publish audit). */
export function mainPlayAngleTeamsAtBookie(
  picks: PickLeg[],
  bookie: string,
  ctx?: BuilderRungContext
): number {
  const rungCtx = ctx ?? builderRungContextFromAngleFirst();
  const teams = new Set<string>();
  for (const leg of picks) {
    if (!angleLegStructuralAtBookie(leg, bookie, rungCtx)) continue;
    teams.add(leg.team);
  }
  return teams.size;
}

export function maxMainPlayAngleTeamsAtAnyBookie(
  picks: PickLeg[],
  bookies: readonly string[],
  ctx?: BuilderRungContext
): { bookie: string; teams: number } {
  let best = { bookie: "", teams: 0 };
  for (const bookie of bookies) {
    const teams = mainPlayAngleTeamsAtBookie(picks, bookie, ctx);
    if (teams > best.teams) best = { bookie, teams };
  }
  return best;
}