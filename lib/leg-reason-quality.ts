import type { PickLeg, PlayerGameLog } from "./types.js";
import type { LegReason } from "./leg-reason-types.js";
import { normalizeLegReasons } from "./leg-reason-types.js";
import { gateLegReasons } from "./reason-gate.js";
import {
  buildLineContextHeadline,
  isLineContextHeadline,
} from "./leg-line-context.js";
import {
  isInjuryRedistributionReason,
  isOpponentBigInjuryLine,
} from "./injury-reason.js";
import { parseAbsenceStatSample } from "./main-play-angle-lift.js";

function sampleMatchesLegMarket(
  sample: NonNullable<ReturnType<typeof parseAbsenceStatSample>>,
  market: PickLeg["market"]
): boolean {
  const want = market === "3pm" ? "3pm" : market.replace(/^q1/, "");
  return sample.stat === want;
}
import { parseBoostFromReasonText } from "./leg-angle-absence-context.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

export const DISPLAY_ABSENCE_MIN_GAMES = 3;
export const DISPLAY_ABSENCE_MIN_PP = 0.03;
export const DISPLAY_ABSENCE_MIN_LIFT_FRAC = 0.08;

const R_ABSENCE_TAG = /^playbook:R[1-4]$/;

function seasonAvgForMarket(leg: PickLeg): number {
  const sa = leg.seasonAvg;
  if (!sa) return 0;
  if (leg.market === "3pm") return sa.threes;
  if (leg.market === "reb") return sa.reb;
  if (leg.market === "ast") return sa.ast;
  if (leg.market === "pts") return sa.pts;
  return 0;
}

/** Rough map from stat boost to probability lift at this line. */
export function estimatedProbLiftFromBoost(
  boost: number,
  line: number,
  market: PickLeg["market"]
): number {
  if (!(boost > 0)) return 0;
  const scale =
    market === "pts" ? 0.022 : market === "reb" ? 0.028 : market === "ast" ? 0.026 : 0.02;
  const lineFactor = line > 0 ? Math.min(1.4, 12 / line) : 1;
  return boost * scale * lineFactor;
}

/** Shared gate for display, golden metrics, and playbook R1–R4 stamping. */
export function legHasQualifyingAbsenceAngle(leg: PickLeg): boolean {
  return (leg.reasons ?? []).some((r) => {
    const t = r.text;
    if (isOpponentBigInjuryLine(t)) return true;
    if (!isInjuryRedistributionReason(t)) return false;
    return qualifiesDisplayAbsenceReason(t, leg);
  });
}

export function qualifiesDisplayAbsenceReason(
  text: string,
  leg: PickLeg
): boolean {
  const t = text.trim();
  if (!isInjuryRedistributionReason(t)) return false;
  if (isOpponentBigInjuryLine(t)) return true;

  const sample = parseAbsenceStatSample(t);
  if (sample && sampleMatchesLegMarket(sample, leg.market)) {
    if (sample.games < DISPLAY_ABSENCE_MIN_GAMES) return false;
    const rawLift = sample.without - sample.season;
    if (!(rawLift > 0)) return false;
    const liftFrac = sample.season > 0 ? rawLift / sample.season : 0;
    const pp = estimatedProbLiftFromBoost(rawLift, leg.line, leg.market);
    return (
      pp + 1e-9 >= DISPLAY_ABSENCE_MIN_PP ||
      liftFrac + 1e-9 >= DISPLAY_ABSENCE_MIN_LIFT_FRAC
    );
  }

  const boost = parseBoostFromReasonText(t, leg.market);
  if (boost != null) {
    const pp = estimatedProbLiftFromBoost(boost, leg.line, leg.market);
    return pp + 1e-9 >= DISPLAY_ABSENCE_MIN_PP;
  }

  if (/\bout\s*→/i.test(t) && sample) return false;
  return false;
}

export function isThinRoleRedistribution(text: string): boolean {
  return /\(\d+\s+game(?:s)?\s*\+\s*role\)/i.test(text.trim());
}

function reasonEffectScore(reason: LegReason, leg: PickLeg): number {
  const t = reason.text;
  if (isLineContextHeadline(t)) return 100;
  if (reason.type === "injury" && qualifiesDisplayAbsenceReason(t, leg)) return 8;
  if (reason.type === "matchup" || reason.type === "rank") {
    return 5 + Math.abs(leg.matchupDeltaPp ?? 0);
  }
  if (reason.type === "form") {
    const m = t.match(/(\d+)\s+of\s+last\s+(\d+)/i) ?? t.match(/(\d+)\/(\d+)/);
    if (m) {
      const hits = Number(m[1]);
      const n = Number(m[2]);
      if (n > 0) return 3 + hits / n;
    }
    return 2.5;
  }
  if (reason.type === "tracking") return 3;
  if (reason.type === "h2h") return 2.5;
  if (reason.type === "avg") return 2;
  if (reason.type === "pace") return 1.8;
  if (reason.type === "min") return 1.2;
  return 0.5;
}

function stripWeakAbsenceAngleTags(leg: PickLeg): void {
  const hasStrong = (leg.reasons ?? []).some(
    (r) =>
      isInjuryRedistributionReason(r.text) &&
      qualifiesDisplayAbsenceReason(r.text, leg)
  );
  if (hasStrong) return;
  leg.tags = (leg.tags ?? []).filter(
    (tag) => !R_ABSENCE_TAG.test(tag) && !tag.startsWith("absence-freshness:")
  );
}

export function applyLegReasonQualityToPick(
  leg: PickLeg,
  logs: PlayerGameLog[],
  catalog: PickLeg[],
  bookie = "Sportsbet"
): void {
  if (leg.market.startsWith("q1")) return;
  const headline = buildLineContextHeadline({ leg, logs, catalog, bookie });
  let reasons = normalizeLegReasons(leg.reasons ?? []).filter(
    (r) => !isLineContextHeadline(r.text)
  );

  const minors: string[] = [];
  const body: LegReason[] = [];
  for (const r of reasons) {
    if (r.type === "price") continue;
    if (isThinRoleRedistribution(r.text)) {
      minors.push(`minor: ${r.text}`);
      continue;
    }
    if (
      isInjuryRedistributionReason(r.text) &&
      !isOpponentBigInjuryLine(r.text) &&
      !qualifiesDisplayAbsenceReason(r.text, leg)
    ) {
      if (isThinRoleRedistribution(r.text)) {
        minors.push(`minor: ${r.text}`);
      }
      continue;
    }
    body.push(r);
  }

  body.sort(
    (a, b) => reasonEffectScore(b, leg) - reasonEffectScore(a, leg) || a.text.localeCompare(b.text)
  );
  const gated = gateLegReasons(body, leg.market, 4, leg.line);
  const lineCtx: LegReason = { type: "context", text: headline };
  const minorReasons = minors.slice(0, 1).map((text) => ({
    type: "other" as const,
    text,
  }));

  leg.reasons = [lineCtx, ...gated, ...minorReasons];
  leg.reasonLine = [headline, ...gated.map((r) => r.text)].join(" · ");
  stripWeakAbsenceAngleTags(leg);
}

export function applyLegReasonQuality(
  picks: PickLeg[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  bookie = "Sportsbet"
): void {
  for (const leg of picks) {
    const logs = logsByPlayer.get(leg.playerId) ?? [];
    applyLegReasonQualityToPick(leg, logs, picks, bookie);
  }
}