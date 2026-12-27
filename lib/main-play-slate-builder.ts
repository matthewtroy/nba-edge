import type { InjuryEntry, PickLeg } from "./types.js";
import {
  isMainPlayValueFillLeg,
  isQualifyingMainPlayAngleLeg,
} from "./main-play-angle-lift.js";
import { qualifiesMainPlayEvValueFill } from "./main-play-ev-value-fill.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import {
  mainPlayAbsenceException,
  mainPlayStructuralOk,
} from "./main-play-eligibility.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { isOutOrDoubtful } from "./injury-match.js";
import {
  PLAYBOOK_OFFICIAL_PRICE_MAX,
  qualifiesPlaybookMainStarterSlot,
} from "./playbook-official-eligibility.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";

export const MAIN_PLAY_SLATE_LEG_MIN = 1.5;
export const MAIN_PLAY_SLATE_FILL_MAX = 4;
export const MAIN_PLAY_SLATE_MIN_LEGS = 3;

export type MainPlaySlateContext = {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  slateSize: number;
};

const SLATE_REB_ANGLE_PLAYS = new Set(["R1", "R2", "R4"]);

function mainPlaySlateRebAngle(leg: PickLeg): boolean {
  if (isQualifyingMainPlayAngleLeg(leg)) return true;
  if (leg.market !== "reb") return false;
  const play = playbookPlayFromLeg(leg);
  if (!play || !SLATE_REB_ANGLE_PLAYS.has(play)) return false;
  const strength = Number(leg.signals?.context?.angleStrength ?? 0);
  if (strength > 0) return true;
  return (leg.reasons ?? []).some((r) => r.type === "injury");
}

export function mainPlaySlateRank(leg: PickLeg): number {
  const angle = isQualifyingMainPlayAngleLeg(leg);
  const rebAngle = mainPlaySlateRebAngle(leg);
  const starter =
    leg.starter === true &&
    leg.starterEligible === true &&
    leg.market !== "3pm";
  if (rebAngle && leg.market === "reb" && starter) return 50;
  if (angle && leg.market === "ast" && starter) return 45;
  if (rebAngle && leg.market === "reb") return 40;
  if (leg.market === "reb" && starter) return 28;
  if (angle && leg.market === "ast") return 26;
  if (leg.market === "reb") return 22;
  if (leg.market === "ast") return 20;
  if (angle) return 18;
  if (leg.market === "pts") return 8;
  return 0;
}

function teamMates(picks: PickLeg[], leg: PickLeg): PickLeg[] {
  return picks.filter(
    (p) => p.gameId === leg.gameId && p.team === leg.team && p.playerId !== leg.playerId
  );
}

/** Clear first scorer among available teammates tonight; high-usage mate out unlocks points on multi-game slates. */
export function qualifiesMainPlayPointsLeg(leg: PickLeg, ctx: MainPlaySlateContext): boolean {
  if (leg.market !== "pts") return true;
  const mates = teamMates(ctx.picks, leg);
  const injuredIds = new Set(
    ctx.injuries.filter((i) => isOutOrDoubtful(i.status)).map((i) => i.playerId)
  );
  const available = [leg, ...mates].filter((p) => !injuredIds.has(p.playerId));
  const usage = (p: PickLeg) => {
    const fromAvg = p.seasonAvg?.pts;
    if (fromAvg != null && fromAvg > 0) return fromAvg;
    return p.market === "pts" ? p.projectedMinutes ?? 0 : 0;
  };
  const sorted = [...available].sort((a, b) => usage(b) - usage(a));
  if (sorted[0]?.playerId !== leg.playerId) return false;
  const second = sorted[1];
  if (!second) return true;
  const gap = usage(leg) - usage(second);
  if (gap < 2) return false;
  // Single-game Main Play needs a scorer leg: reb vs opposing pts/ast clash rules leave no 3-leg card otherwise.
  if (ctx.slateSize === 1) return true;
  const highUsageOut = mates.some(
    (m) => injuredIds.has(m.playerId) && usage(m) >= usage(leg) * 0.75
  );
  return highUsageOut;
}

export function qualifiesMainPlaySlateLeg(
  leg: PickLeg,
  bookie: string,
  ctx: MainPlaySlateContext
): boolean {
  if (leg.market === "3pm") return false;
  const angle = isQualifyingMainPlayAngleLeg(leg);
  const valueFill =
    !angle &&
    (qualifiesMainPlayEvValueFill(leg, bookie) || isMainPlayValueFillLeg(leg));
  if (angle) {
    if (!qualifiesPlaybookMainStarterSlot(leg)) return false;
    if (leg.tags.includes("Check news")) return false;
    if (legHasNegativeRoleRisk(leg)) return false;
    if (leg.questionableUsageBlocked === true) return false;
  } else if (valueFill) {
    if (
      !mainPlayStructuralOk(leg) &&
      !qualifiesPlaybookMainStarterSlot(leg) &&
      !mainPlayAbsenceException(leg)
    ) {
      return false;
    }
  } else {
    if (!mainPlayStructuralOk(leg)) return false;
    const starterOk =
      (leg.starter === true && leg.starterEligible === true) ||
      mainPlayAbsenceException(leg);
    if (!starterOk) return false;
  }
  const price = legPriceAtBookie(leg, bookie);
  if (price == null || price + 1e-9 < MAIN_PLAY_SLATE_LEG_MIN) return false;
  if (price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9 && !angle) {
    return false;
  }
  if (!angle && !valueFill && !qualifiesMainPlayPointsLeg(leg, ctx)) return false;
  return true;
}

export function compareMainPlaySlateLegs(a: PickLeg, b: PickLeg): number {
  const ra = mainPlaySlateRank(a);
  const rb = mainPlaySlateRank(b);
  if (rb !== ra) return rb - ra;
  const pa = a.probability ?? 0;
  const pb = b.probability ?? 0;
  if (pb !== pa) return pb - pa;
  return (a.bestPrice ?? 0) - (b.bestPrice ?? 0);
}

export function maxMainPlayLegsPerTeam(slateSize: number): number {
  return slateSize <= 2 ? 2 : 1;
}