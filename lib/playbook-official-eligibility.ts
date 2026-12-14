import type { PickLeg } from "./types.js";
import { playbookPlayPriority } from "./playbook/play-priority.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { MAIN_PLAY_COMBINED_MIN } from "./pricing-config.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { STARTER_REPLACED_TAG } from "./leg-rules/starter-replaced.js";
import { supportiveReasons } from "./leg-reason-supportive.js";
import { normalizeLegReasons } from "./leg-reason-types.js";
import { LEG_TIER_STRENGTH_THRESHOLDS } from "./leg-tier.js";
import {
  builderLegHasAntiBet,
  builderLegHasMyBookiePrice,
  builderLegMeetsCardPrice,
  compareCardBuilderLegs,
  qualifiesCardBuilderLeg,
} from "./builder-leg-eligibility.js";
import { passesFormGuard } from "./form-guard.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import { legHasNegativeRoleRisk } from "./role-risk.js";
import { mainPlayReasonBeyondRankAvg } from "./leg-display.js";
import { isPriorityAngleLeg } from "./priority-angles.js";
import { cappedStarterProductionOk } from "./capped-starter-minutes.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import {
  absenceSampleHitRateAtLine,
  meetsAbsenceSampleHitRate,
  playbookCoreMarketLineOk,
} from "./playbook/absence-sample-hit.js";
import type { InjuryEntry, PlayerGameLog } from "./types.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";

/** Meaningful angle legs may sit under the 28-min bench floor (e.g. Hyland ~27). */
const MAIN_PLAY_ANGLE_MINUTES_FLOOR = 24;

/** Playbook official single-leg decimal band (exact line at shown bookie). */
export const PLAYBOOK_OFFICIAL_PRICE_MIN = 1.5;
/** Main Play angle legs may price below $1.50 when still ≥ this × fair at the build bookie. */
export const MAIN_PLAY_ANGLE_MIN_FAIR_MULTIPLIER = 0.97;
/** Main / Double Up / Booster leg band at the shown bookie. */
export const PLAYBOOK_OFFICIAL_PRICE_MAX = 4;

export const PLAYBOOK_MAIN_LEGS_MIN = 3;
export const PLAYBOOK_MAIN_LEGS_MAX = 3;

export const LONGSHOT_LEG_PRICE_MIN = 4;
export const LONGSHOT_LEG_PRICE_MAX = 15;
/** @deprecated Legacy multi longshot combo floor; new Longshot is single-leg only. */
export const LONGSHOT_COMBINED_MIN = MAIN_PLAY_COMBINED_MIN;
export const LONGSHOT_MIN_CALIBRATED_EDGE = 0.15;

/** Main Play has no combined floor. The product of the three legs is capped here. */
export const PLAYBOOK_MAIN_COMBINED_MIN = 0;
export const PLAYBOOK_MAIN_COMBINED_MAX = 25;

const ABSENCE_PLAY_IDS = new Set<PlaybookPlayId>(["R1", "R2", "R3", "R4"]);
const FORM_RANK_ONLY_REASON = new Set(["form", "rank", "avg"]);

export function playbookOfficialPoolActive(picks: PickLeg[]): boolean {
  return (
    picks.length > 0 &&
    picks.every((p) => playbookPlayFromLeg(p) != null)
  );
}

function legBookieDecimal(leg: PickLeg, bookie?: string): number | null {
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  return price != null && price > 1 ? price : null;
}

/** Playbook card price floor (≥90% of fair at shown bookie). */
export function playbookOfficialLegMeetsEdge(leg: PickLeg, bookie?: string): boolean {
  return builderLegMeetsCardPrice(leg, bookie);
}

export function mainPlayAngleLegPriceOk(leg: PickLeg, bookie?: string): boolean {
  const price = legBookieDecimal(leg, bookie);
  if (price == null) return false;
  if (price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9) return false;
  if (
    price + 1e-9 >= PLAYBOOK_OFFICIAL_PRICE_MIN &&
    price <= PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9
  ) {
    return true;
  }
  return (
    price + 1e-9 >= edgeFairPrice(leg) * MAIN_PLAY_ANGLE_MIN_FAIR_MULTIPLIER
  );
}

export function playbookOfficialLegInBand(leg: PickLeg, bookie?: string): boolean {
  const price = legBookieDecimal(leg, bookie);
  if (price == null) return false;
  if (isQualifyingMainPlayAngleLeg(leg) && mainPlayAngleLegPriceOk(leg, bookie)) {
    return true;
  }
  return price + 1e-9 >= PLAYBOOK_OFFICIAL_PRICE_MIN && price <= PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9;
}

export function qualifiesPlaybookOfficialLeg(leg: PickLeg, bookie?: string): boolean {
  if (!qualifiesCardBuilderLeg(leg, bookie)) return false;
  if (leg.tags.includes("Price only")) return false;
  if (!passesFormGuard(leg)) return false;
  if (!playbookOfficialLegInBand(leg, bookie)) return false;
  return true;
}

/** R1–R4 are absence plays. The engine only stamps them after the rotation gate passes. */
export function playbookAbsencePlay(leg: PickLeg): PlaybookPlayId | null {
  const play = playbookPlayFromLeg(leg);
  return play && ABSENCE_PLAY_IDS.has(play) ? play : null;
}

/** Main/DU structural starter bench exception: absence plays with 28+ min or projected starter. */
export function qualifiesPlaybookMainStarterSlot(leg: PickLeg): boolean {
  if (leg.starter === true && leg.starterEligible === true) return true;
  if (cappedStarterProductionOk(leg)) return true;
  if (isPriorityAngleLeg(leg) && (leg.projectedMinutes ?? 0) + 1e-9 >= 18) return true;
  if (
    isQualifyingMainPlayAngleLeg(leg) &&
    (leg.projectedMinutes ?? 0) + 1e-9 >= MAIN_PLAY_ANGLE_MINUTES_FLOOR
  ) {
    return true;
  }
  if (!playbookAbsencePlay(leg)) return false;
  if (leg.tags.includes(STARTER_REPLACED_TAG)) return true;
  if (leg.starterEligible === true) return true;
  return (leg.projectedMinutes ?? 0) + 1e-9 >= 28;
}

export function legHasPlaybookAngleReason(leg: PickLeg): boolean {
  if ((leg.tags ?? []).includes(R1_RATE_TAG)) return true;
  if (isPriorityAngleLeg(leg)) return true;
  if (!playbookPlayFromLeg(leg)) return false;
  const reasons = supportiveReasons(normalizeLegReasons(leg.reasons ?? []), leg);
  return reasons.some((r) => !FORM_RANK_ONLY_REASON.has(r.type));
}

export function qualifiesPlaybookDoubleUpStructural(leg: PickLeg): boolean {
  return (
    qualifiesPlaybookMainStarterSlot(leg) &&
    isMainPlayStatLine(leg.market, leg.line) &&
    !leg.market.startsWith("q1") &&
    !leg.ageB2B &&
    !leg.tags.includes("Check news") &&
    !legHasNegativeRoleRisk(leg) &&
    leg.questionableUsageBlocked !== true &&
    legHasPlaybookAngleReason(leg)
  );
}

export function qualifiesPlaybookMainStructural(leg: PickLeg): boolean {
  return (
    qualifiesPlaybookMainStarterSlot(leg) &&
    isMainPlayStatLine(leg.market, leg.line) &&
    !leg.market.startsWith("q1") &&
    !leg.tags.includes("Check news") &&
    !legHasNegativeRoleRisk(leg) &&
    leg.questionableUsageBlocked !== true &&
    mainPlayReasonBeyondRankAvg(leg)
  );
}

export function qualifiesPlaybookMainLeg(
  leg: PickLeg,
  bookie?: string,
  opts?: {
    injuries?: InjuryEntry[];
    logsByPlayer?: Map<string, PlayerGameLog[]>;
  }
): boolean {
  const price = legBookieDecimal(leg, bookie);
  if (price == null) return false;
  if (isQualifyingMainPlayAngleLeg(leg)) {
    if (!mainPlayAngleLegPriceOk(leg, bookie)) return false;
  } else {
    if (price + 1e-9 < PLAYBOOK_OFFICIAL_PRICE_MIN) return false;
    if (price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9) return false;
  }
  if (!playbookCoreMarketLineOk(leg)) return false;
  if (!playbookAbsencePlay(leg) && !(leg.tags ?? []).includes(R1_RATE_TAG)) {
    return false;
  }
  if (opts?.injuries?.length && opts.logsByPlayer) {
    const rate = absenceSampleHitRateAtLine({
      leg,
      injuries: opts.injuries,
      logsByPlayer: opts.logsByPlayer,
    });
    if (rate != null && !meetsAbsenceSampleHitRate(rate)) return false;
  }
  const cardOk =
    qualifiesCardBuilderLeg(leg, bookie) ||
    (cappedStarterProductionOk(leg) &&
      builderLegHasMyBookiePrice(leg, bookie) &&
      !builderLegHasAntiBet(leg) &&
      builderLegMeetsCardPrice(leg, bookie)) ||
    (isQualifyingMainPlayAngleLeg(leg) &&
      builderLegHasMyBookiePrice(leg, bookie) &&
      !builderLegHasAntiBet(leg) &&
      builderLegMeetsCardPrice(leg, bookie));
  if (!cardOk) return false;
  if (leg.tags.includes("Price only")) return false;
  // L10 includes with-absentee games; meaningful without-sample angles use that sample instead.
  if (!passesFormGuard(leg) && !isQualifyingMainPlayAngleLeg(leg)) return false;
  return qualifiesPlaybookMainStructural(leg);
}

export function sortPlaybookOfficialLegs(a: PickLeg, b: PickLeg): number {
  const playA = playbookPlayFromLeg(a);
  const playB = playbookPlayFromLeg(b);
  const priA = playA ? playbookPlayPriority(playA) : 0;
  const priB = playB ? playbookPlayPriority(playB) : 0;
  if (priB !== priA) return priB - priA;
  const priceA = a.bestPrice ?? 0;
  const priceB = b.bestPrice ?? 0;
  const distA = Math.abs(priceA - 2.0);
  const distB = Math.abs(priceB - 2.0);
  if (distA !== distB) return distA - distB;
  const strengthCmp = compareCardBuilderLegs(a, b, a.bestBookie ?? undefined);
  if (strengthCmp !== 0) return strengthCmp;
  if (b.probability !== a.probability) return b.probability - a.probability;
  const edgeA = (a.bestPrice ?? 0) - a.takeAt;
  const edgeB = (b.bestPrice ?? 0) - b.takeAt;
  return edgeB - edgeA;
}