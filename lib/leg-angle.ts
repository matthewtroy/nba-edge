import type { DefenseRatingsBundle } from "./defense-ratings.js";
import { defenseRankFor } from "./defense-ratings.js";
import type { LegReason } from "./leg-reason-types.js";
import { normalizeLegReasons } from "./leg-reason-types.js";
import type { PickLeg } from "./types.js";
import {
  combineTeammateInjuryReasonForMarket,
  injuryReasonForMarket,
  isInjuryRedistributionReason,
  isOpponentBigInjuryLine,
} from "./injury-reason.js";
import { isSupportiveReason } from "./leg-reason-supportive.js";

export type LegAngleKind = "ABSENCE" | "ROLE" | "MATCHUP";

export interface LegAngle {
  kind: LegAngleKind;
  text: string;
  evidence?: string;
  strength: number;
}

const PLAYING_MORE_ONLY = /^playing more:|^minutes up:/i;

export function isPlayingMoreOnlyAngle(reasons: LegReason[]): boolean {
  const hasMin = reasons.some(
    (r) => r.type === "min" || PLAYING_MORE_ONLY.test(r.text)
  );
  if (!hasMin) return false;
  const hasCause = reasons.some(
    (r) =>
      (r.type === "injury" && injuryAbsenceText(r.text)) ||
      /starting|starter|promoted|lineup|coach|return(s|ing)? to/i.test(r.text)
  );
  return !hasCause;
}

function injuryAbsenceText(text: string): boolean {
  if (isOpponentBigInjuryLine(text)) return true;
  return isInjuryRedistributionReason(text);
}

function parseMatchupRank(text: string): number | null {
  const m = text.match(/rank\s*#?\s*(\d+)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function roleCausePresent(reasons: LegReason[]): boolean {
  return reasons.some(
    (r) =>
      (r.type === "injury" && injuryAbsenceText(r.text) && !isOpponentBigInjuryLine(r.text)) ||
      /starting|starter|promoted|lineup|coach|return(s|ing)? to|with .+ out/i.test(r.text) ||
      (r.type === "angle" && /role|starter/i.test(r.text))
  );
}

function wwBoostLineForMarket(text: string, market: string): boolean {
  if (!/(?:out|questionable|doubtful|probable)\s*→\s*\+[\d.]/i.test(text)) return false;
  const stat = market.replace(/^q1/, "");
  if (stat === "pts" || market === "q1pts") return /\+\s*[\d.]+\s*pts\b/i.test(text);
  if (stat === "reb" || market === "q1reb") return /\+\s*[\d.]+\s*reb\b/i.test(text);
  if (stat === "ast" || market === "q1ast") return /\+\s*[\d.]+\s*ast\b/i.test(text);
  if (market === "3pm") return /\+\s*[\d.]+\s*(?:3pm|threes)\b/i.test(text);
  return false;
}

function absenceAngles(leg: PickLeg, reasons: LegReason[]): LegAngle[] {
  const out: LegAngle[] = [];
  const combined = combineTeammateInjuryReasonForMarket(reasons, leg.market);
  if (combined) {
    out.push({
      kind: "ABSENCE",
      text: combined,
      strength: 3,
      evidence: "teammate-out redistribution",
    });
  }
  const injuryLine = injuryReasonForMarket(reasons, leg.market);
  if (injuryLine && !out.some((a) => a.text === injuryLine)) {
    out.push({
      kind: "ABSENCE",
      text: injuryLine,
      strength: 3,
      evidence: "injury-reason market",
    });
  }
  for (const r of reasons) {
    if (wwBoostLineForMarket(r.text, leg.market) && !out.some((a) => a.text === r.text)) {
      out.push({
        kind: "ABSENCE",
        text: r.text,
        strength: 2,
        evidence: "log with-without boost",
      });
    }
    if (r.type !== "injury" && r.type !== "context" && r.type !== "other") continue;
    if (!injuryAbsenceText(r.text) && !wwBoostLineForMarket(r.text, leg.market)) continue;
    if (isOpponentBigInjuryLine(r.text) && leg.market === "reb") {
      out.push({
        kind: "ABSENCE",
        text: r.text.replace(/\s+/g, " ").trim(),
        strength: 3,
        evidence: "opponent-big-out",
      });
      continue;
    }
    if (
      /without .+ →|with\/without|log absen/i.test(r.text) &&
      !out.some((a) => a.text === r.text)
    ) {
      out.push({
        kind: "ABSENCE",
        text: r.text,
        strength: 2,
        evidence: "with-without split",
      });
    }
  }
  return out;
}

function roleAngles(leg: PickLeg, reasons: LegReason[]): LegAngle[] {
  if (reasons.some((r) => r.type === "roleRisk" || /^role risk:/i.test(r.text))) return [];
  if (isPlayingMoreOnlyAngle(reasons)) return [];
  if (!roleCausePresent(reasons)) return [];
  const out: LegAngle[] = [];
  for (const r of reasons) {
    if (r.type === "tracking" && /more shots|fga|potential ast|3pa|usage/i.test(r.text)) {
      out.push({ kind: "ROLE", text: r.text, strength: 2, evidence: "usage tracking" });
    }
    if (r.type === "min" && PLAYING_MORE_ONLY.test(r.text)) {
      const cause = reasons.find(
        (x) => x.type === "injury" && injuryAbsenceText(x.text)
      )?.text;
      const text = cause ? `${r.text} (${cause.split(":")[0]?.slice(0, 40)})` : r.text;
      out.push({ kind: "ROLE", text, strength: 2, evidence: "minutes with cause" });
    }
    if (r.type === "angle" && /role|starter/i.test(r.text)) {
      out.push({ kind: "ROLE", text: r.text, strength: 2 });
    }
  }
  return out;
}

function matchupAngles(
  leg: PickLeg,
  reasons: LegReason[],
  defense: DefenseRatingsBundle | undefined,
  defendingTeamId: string | undefined,
  playerPosition: string | undefined
): LegAngle[] {
  const out: LegAngle[] = [];
  for (const r of reasons) {
    if (r.type !== "matchup" && r.type !== "rank" && r.type !== "pace") continue;
    const rank = parseMatchupRank(r.text);
    if (rank != null && (rank <= 5 || rank >= 26)) {
      out.push({ kind: "MATCHUP", text: r.text, strength: rank <= 5 ? 2 : 1 });
    }
  }
  if (!out.length && defense && defendingTeamId) {
    const rank = defenseRankFor(defense, defendingTeamId, playerPosition, leg.market);
    if (rank != null && rank <= 5) {
      const stat =
        leg.market === "3pm" ? "threes" : leg.market.replace(/^q1/, "");
      out.push({
        kind: "MATCHUP",
        text: `Opponent top-5 allowing ${stat} to position (rank #${rank})`,
        strength: 2,
      });
    }
  }
  return out;
}

export function buildLegAngles(input: {
  leg: PickLeg;
  reasons?: LegReason[];
  defense?: DefenseRatingsBundle;
  defendingTeamId?: string;
  playerPosition?: string;
}): LegAngle[] {
  const reasons = normalizeLegReasons(input.reasons ?? input.leg.reasons ?? []);
  const seen = new Set<string>();
  const all = [
    ...absenceAngles(input.leg, reasons),
    ...roleAngles(input.leg, reasons),
    ...matchupAngles(
      input.leg,
      reasons,
      input.defense,
      input.defendingTeamId,
      input.playerPosition
    ),
  ].filter((a) => {
    const key = `${a.kind}:${a.text.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  all.sort((a, b) => b.strength - a.strength || a.kind.localeCompare(b.kind));
  return all;
}

export function strongestAngleText(angles: LegAngle[]): string | undefined {
  return angles[0]?.text;
}

export function angleScore(angles: LegAngle[]): number {
  return angles.reduce((s, a) => s + a.strength, 0);
}

export function legHasAngleForMarket(
  leg: PickLeg,
  ctx?: {
    defense?: DefenseRatingsBundle;
    defendingTeamId?: string;
    playerPosition?: string;
  }
): boolean {
  return buildLegAngles({ leg, ...ctx }).length > 0;
}

export function modelMarketGapP(leg: PickLeg): number {
  const model = leg.modelProbability ?? leg.probability;
  const market =
    leg.marketProbability ??
    (leg.bestPrice != null && leg.bestPrice > 1 ? 1 / leg.bestPrice : null);
  if (market == null) return 0;
  return model - market;
}

/** >8pp model vs de-vigged market requires an angle explaining the bullish model. */
export function unexplainedModelGap(leg: PickLeg, angles: LegAngle[]): boolean {
  if (modelMarketGapP(leg) <= 0.08 + 1e-9) return false;
  return angles.length === 0;
}

export function applyAngleFirstReasonOrder(leg: PickLeg, angles: LegAngle[]): void {
  const top = strongestAngleText(angles);
  if (!top) return;
  leg.reasonLine = top;
  const reasons = normalizeLegReasons(leg.reasons ?? []);
  const idx = reasons.findIndex(
    (r) => r.text.toLowerCase() === top.toLowerCase() || top.includes(r.text.slice(0, 12))
  );
  if (idx > 0) {
    const [hit] = reasons.splice(idx, 1);
    reasons.unshift(hit);
    leg.reasons = reasons;
  }
}

/** Leg still has supportive stats copy; fails angle-first official gate when true. */
export function legOfficialAngleOnlyFailure(
  leg: PickLeg,
  angles: LegAngle[],
  peckingBlocked: boolean
): boolean {
  if (peckingBlocked) return true;
  if (!angles.length) return true;
  if (unexplainedModelGap(leg, angles)) return true;
  return false;
}

export function legPriceOnlyTagEligible(leg: PickLeg): boolean {
  const reasons = normalizeLegReasons(leg.reasons ?? []);
  return reasons.some((r) => isSupportiveReason(r, leg));
}