import type { PickLeg, SlateGame } from "./types.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legPriceAtBookie } from "./single-bookie.js";
import {
  gateLineViolation,
  mainPlayStarterOrLikely,
} from "./main-play-eligibility.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { passesFormGuard } from "./form-guard.js";
import {
  LONGSHOT_LEG_PRICE_MAX,
  LONGSHOT_LEG_PRICE_MIN,
  LONGSHOT_MIN_CALIBRATED_EDGE,
} from "./playbook-official-eligibility.js";

export const LONGSHOT_NOT_BUILT_HEADING = "No longshot today";

function hasCheckNews(leg: PickLeg): boolean {
  return leg.tags.includes("Check news");
}

export function longshotCorrectedFair(leg: PickLeg): number {
  return edgeFairPrice(leg);
}

export function longshotPriceBeatsCorrectedFair(
  leg: PickLeg,
  bookie: string
): boolean {
  const price = legPriceAtBookie(leg, bookie);
  const fair = longshotCorrectedFair(leg);
  if (price == null || price <= 1 || fair <= 1) return false;
  return price + 1e-9 >= fair;
}

export function longshotCalibratedEdgeFraction(
  leg: PickLeg,
  bookie: string
): number {
  const price = legPriceAtBookie(leg, bookie);
  const fair = longshotCorrectedFair(leg);
  if (price == null || price <= 1 || fair <= 1) return -1;
  return price / fair - 1;
}

export function longshotHitLineTwiceInLast10(leg: PickLeg): boolean {
  const vals = leg.lastTenStatValues ?? [];
  if (vals.length >= 4) {
    const hits = vals.filter(
      (v) => v != null && Number.isFinite(v) && v >= leg.line
    ).length;
    if (hits >= 2) return true;
  }
  const marks = leg.recentTenVsLine ?? [];
  if (marks.length >= 4) {
    return marks.filter((m) => m === "hit").length >= 2;
  }
  return false;
}

export type LongshotFailCode =
  | "no_angle"
  | "not_starter"
  | "l10"
  | "fair"
  | "price_band"
  | "edge";

/** Publish gate for a priced longshot leg (no hardcoded players). */
export function longshotLegMeetsPublishRules(
  leg: PickLeg,
  bookie: string
): { ok: true } | { ok: false; code: LongshotFailCode } {
  if (!isQualifyingMainPlayAngleLeg(leg)) return { ok: false, code: "no_angle" };
  if (!mainPlayStarterOrLikely(leg)) return { ok: false, code: "not_starter" };
  if (!longshotHitLineTwiceInLast10(leg)) return { ok: false, code: "l10" };
  if (hasCheckNews(leg) || leg.tags.includes("Price only")) {
    return { ok: false, code: "no_angle" };
  }
  if (!passesFormGuard(leg)) return { ok: false, code: "not_starter" };
  if (leg.questionable || leg.questionableUsageBlocked === true) {
    return { ok: false, code: "not_starter" };
  }
  const lineGate = gateLineViolation(leg, false, { mainPlay: true });
  if (lineGate) return { ok: false, code: "not_starter" };
  const price = legPriceAtBookie(leg, bookie);
  if (
    price == null ||
    price + 1e-9 < LONGSHOT_LEG_PRICE_MIN ||
    price > LONGSHOT_LEG_PRICE_MAX + 1e-9
  ) {
    return { ok: false, code: "price_band" };
  }
  if (!longshotPriceBeatsCorrectedFair(leg, bookie)) {
    return { ok: false, code: "fair" };
  }
  if (
    longshotCalibratedEdgeFraction(leg, bookie) + 1e-9 <
    LONGSHOT_MIN_CALIBRATED_EDGE
  ) {
    return { ok: false, code: "edge" };
  }
  return { ok: true };
}

const FAIL_COPY: Record<LongshotFailCode, string> = {
  no_angle: "no current angle legs on the slate",
  not_starter: "no confirmed or likely starters on angle legs",
  l10: "no angle leg hit this rung at least twice in the last 10",
  fair: "no leg priced above corrected fair",
  price_band: `no leg in the $${LONGSHOT_LEG_PRICE_MIN}–$${LONGSHOT_LEG_PRICE_MAX} band`,
  edge: `none with ${Math.round(LONGSHOT_MIN_CALIBRATED_EDGE * 100)}%+ calibrated edge over corrected fair`,
};

/** User-facing reason when no longshot is published. */
export function summarizeLongshotNotBuilt(
  picks: PickLeg[],
  _slateGames: SlateGame[] = []
): string {
  const pool = picks.filter(
    (l) => isQualifyingMainPlayAngleLeg(l) && !l.market.startsWith("q1")
  );
  if (!pool.length) {
    return `${LONGSHOT_NOT_BUILT_HEADING}: ${FAIL_COPY.no_angle}.`;
  }
  if (!pool.some((l) => mainPlayStarterOrLikely(l))) {
    return `${LONGSHOT_NOT_BUILT_HEADING}: ${FAIL_COPY.not_starter}.`;
  }
  const l10Pool = pool.filter((l) => mainPlayStarterOrLikely(l));
  if (!l10Pool.some(longshotHitLineTwiceInLast10)) {
    return `${LONGSHOT_NOT_BUILT_HEADING}: ${FAIL_COPY.l10}.`;
  }
  return `${LONGSHOT_NOT_BUILT_HEADING}: ${FAIL_COPY.edge}.`;
}