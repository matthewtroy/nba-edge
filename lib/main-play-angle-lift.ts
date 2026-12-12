import type { PickLeg } from "./types.js";
import { sampleShrinkWeight } from "./sample-probability.js";
import { R1_RATE_TAG } from "./r1-rate.js";
import { canonicalizeAbsenceHeadline } from "./absence-headline.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import { qualifiesMainPlayEvValueFill } from "./main-play-ev-value-fill.js";

/** Relative lift over season average required for a Main Play angle leg. */
export const MAIN_PLAY_ANGLE_LIFT_PCT = 0.2;

/**
 * Absolute shrunk lift floors by market (pts / reb / ast / 3pm).
 * Applied after sample shrink n/(n+5) from sample-probability.
 */
export const MAIN_PLAY_ANGLE_LIFT_ABS = {
  pts: 2.0,
  reb: 1.5,
  ast: 1.5,
  "3pm": 0.7,
} as const;

export type MainPlayAngleStat = keyof typeof MAIN_PLAY_ANGLE_LIFT_ABS;

export type AbsenceStatSample = {
  without: number;
  season: number;
  stat: MainPlayAngleStat;
  games: number;
};

export type MainPlayAngleLift = AbsenceStatSample & {
  rawLift: number;
  shrunkLift: number;
};

/** Shrink a raw without−season lift toward zero with n/(n+5). */
export function shrunkStatLift(rawLift: number, sampleGames: number): number {
  return rawLift * sampleShrinkWeight(sampleGames);
}

export function meaningfulMainPlayAngleLift(input: {
  stat: MainPlayAngleStat;
  without: number;
  season: number;
  games: number;
}): boolean {
  if (!(input.season > 0) || !(input.games > 0)) return false;
  const raw = input.without - input.season;
  if (!(raw > 0)) return false;
  const shrunk = shrunkStatLift(raw, input.games);
  const absMin = MAIN_PLAY_ANGLE_LIFT_ABS[input.stat];
  if (shrunk + 1e-12 < absMin) return false;
  if (shrunk / input.season + 1e-12 < MAIN_PLAY_ANGLE_LIFT_PCT) return false;
  return true;
}

/** Parse without/season/stat/n from an absence headline (any legacy template). */
export function parseAbsenceStatSample(text: string): AbsenceStatSample | null {
  const t = canonicalizeAbsenceHeadline(text.trim());
  const arrow = t.match(
    /(\d+\.\d+)\s+(pts|reb|ast|3pm)\s+in\s+(\d+)\s+games?\s+without (?:him|them)\s+\(vs\s+(\d+\.\d+)\s+avg\)/i
  );
  if (arrow) {
    return {
      without: Number(arrow[1]),
      stat: arrow[2]!.toLowerCase() as MainPlayAngleStat,
      games: Number(arrow[3]),
      season: Number(arrow[4]),
    };
  }
  const withAvg = text.match(
    /averages\s+([\d.]+)\s+(pts|reb|ast|3pm)\s+and\s+\d+\s+min\s+over\s+(\d+)\s+games?\s+\(season\s+([\d.]+)\)/i
  );
  if (withAvg) {
    return {
      without: Number(withAvg[1]),
      stat: withAvg[2]!.toLowerCase() as MainPlayAngleStat,
      games: Number(withAvg[3]),
      season: Number(withAvg[4]),
    };
  }
  const colon = text.match(
    /([\d.]+)\s+(pts|reb|ast|3pm),?\s+\d+\s+min\s+in\s+(\d+)\s+games?\s+without (?:him|them)\s+\(season\s+([\d.]+)\)/i
  );
  if (colon) {
    return {
      without: Number(colon[1]),
      stat: colon[2]!.toLowerCase() as MainPlayAngleStat,
      games: Number(colon[3]),
      season: Number(colon[4]),
    };
  }
  return null;
}

function sampleMatchesLegMarket(sample: AbsenceStatSample, market: PickLeg["market"]): boolean {
  const want = market === "3pm" ? "3pm" : market.replace(/^q1/, "");
  return sample.stat === want;
}

/** Stat-matched without-sample lift from the leg's absence reason (if any). */
export function mainPlayAbsenceLiftFromLeg(leg: PickLeg): MainPlayAngleLift | null {
  const reasons = leg.reasons ?? [];
  for (const r of reasons) {
    const sample = parseAbsenceStatSample(r.text ?? "");
    if (!sample) continue;
    if (!sampleMatchesLegMarket(sample, leg.market)) continue;
    const games =
      sample.games > 0
        ? sample.games
        : typeof leg.withoutSampleGames === "number"
          ? leg.withoutSampleGames
          : 0;
    const rawLift = sample.without - sample.season;
    return {
      ...sample,
      games,
      rawLift,
      shrunkLift: shrunkStatLift(rawLift, games),
    };
  }
  return null;
}

/** Absence / R-rule (or R1-rate) stamped on the leg. */
export function mainPlayAbsenceRuleLeg(leg: PickLeg): boolean {
  const tags = leg.tags ?? [];
  if (tags.includes(R1_RATE_TAG)) return true;
  return tags.some((t) =>
    new RegExp(`^${PLAYBOOK_TAG_PREFIX}R[1-4]$`).test(t)
  );
}

/**
 * Main Play angle leg: absence/R-rule with a meaningful shrunk without-sample lift.
 * Weak R lifts are form/value, not angle.
 */
export function isQualifyingMainPlayAngleLeg(leg: PickLeg): boolean {
  if (!mainPlayAbsenceRuleLeg(leg)) return false;
  const lift = mainPlayAbsenceLiftFromLeg(leg);
  if (!lift) return false;
  return meaningfulMainPlayAngleLift(lift);
}

/** Primary Main Play rank key for angle legs: shrunk lift × model probability. */
export function mainPlayAngleRankKey(leg: PickLeg): number {
  const lift = mainPlayAbsenceLiftFromLeg(leg);
  if (!lift) return 0;
  return Math.max(0, lift.shrunkLift) * Math.max(0, leg.probability);
}

/** Form/value filler (weak R, Value chip, or DD priced over fair) — not an angle. */
export function isMainPlayValueFillLeg(leg: PickLeg): boolean {
  if (isQualifyingMainPlayAngleLeg(leg)) return false;
  if (qualifiesMainPlayEvValueFill(leg, leg.bestBookie ?? undefined)) return true;
  if (leg.tags?.includes("Value")) return true;
  if (leg.market === "dd" || leg.market === "td") {
    const price = leg.bestPrice ?? 0;
    return price > 1 && leg.fairPrice > 1 && price + 1e-9 >= leg.fairPrice * 1.08;
  }
  if (mainPlayAbsenceRuleLeg(leg)) return true;
  return false;
}
