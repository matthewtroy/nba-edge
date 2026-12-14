import type { Market, PickLeg } from "./types.js";
import { hitRateAtLineLast10, lastTenVsLine } from "./leg-history.js";
import { logsForModelRates } from "./baseline.js";
import type { PlayerGameLog } from "./types.js";
import {
  DEFAULT_MIN_EDGE_FAIR,
  syncLegFairTakeAt,
} from "./fair-price-sync.js";
import { legEligibleForPublishedValue, stripPublishedValueFromLeg } from "./l10-band-clamp.js";
import { dedupePlayerGameLogsByGameId, normalizeLogsForPlayer } from "./game-log-normalize.js";
import { ptsFormCorrectedModelP } from "./reb-probability-blend.js";
import {
  isZeroLiftAbsenceHeadline,
  reasonSkipsL10SanityBand,
} from "./absence-angle-leg-sanitize.js";
import {
  meaningfulMainPlayAngleLift,
  parseAbsenceStatSample,
} from "./main-play-angle-lift.js";

export const MODEL_HIT_RATE_AUDIT_GAP_PP = 0.25;
export const MODEL_L10_SANITY_BAND_PP = 0.2;
export const MODEL_HIT_RATE_AUDIT_MIN_GAMES = 8;

export type LadderViolation = {
  playerName: string;
  market: string;
  lowerLine: number;
  higherLine: number;
  lowerP: number;
  higherP: number;
};

/** Over lines: model P must not rise as the line rises (same player + market). */
export function probabilityLadderViolations(picks: PickLeg[]): LadderViolation[] {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  const out: LadderViolation[] = [];
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1]!;
      const hi = sorted[i]!;
      if (hi.probability > lo.probability + 1e-6) {
        out.push({
          playerName: hi.playerName,
          market: hi.market,
          lowerLine: lo.line,
          higherLine: hi.line,
          lowerP: lo.probability,
          higherP: hi.probability,
        });
        if (out.length >= 8) return out;
      }
    }
  }
  return out;
}

export type FairLadderViolation = {
  playerName: string;
  market: string;
  lowerLine: number;
  higherLine: number;
  lowerFair: number;
  higherFair: number;
};

/** Over lines: fair (= 1/p) must not fall as the line rises. */
export function fairLadderViolations(picks: PickLeg[]): FairLadderViolation[] {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    if (p.market === "dd" || p.market === "td") continue;
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  const out: FairLadderViolation[] = [];
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1]!;
      const hi = sorted[i]!;
      if (hi.fairPrice + 1e-6 < lo.fairPrice) {
        out.push({
          playerName: hi.playerName,
          market: hi.market,
          lowerLine: lo.line,
          higherLine: hi.line,
          lowerFair: lo.fairPrice,
          higherFair: hi.fairPrice,
        });
        if (out.length >= 8) return out;
      }
    }
  }
  return out;
}

export type HitRateGapViolation = {
  playerName: string;
  market: string;
  line: number;
  probability: number;
  hitRateLast10: number;
  gapPp: number;
  sampleGames: number;
};

/** Same last-10 window as leg sheet (deduped logs), requiring ≥8 games with stat data. */
export function lastTenHitRateForSanity(
  logs: PlayerGameLog[],
  market: Market,
  line: number,
  minGames = MODEL_HIT_RATE_AUDIT_MIN_GAMES
): number | null {
  const ticks = lastTenVsLine(logs, market, line).filter((t) => t !== "na");
  if (ticks.length < minGames) return null;
  return ticks.filter((t) => t === "hit").length / ticks.length;
}

export type L10SanityBandResult = {
  p: number;
  /** True when band clamp/floor changed p (not pass-through). */
  clampDriven: boolean;
};

/** Clamp model p to ±MODEL_L10_SANITY_BAND_PP of last-10 hit rate (n≥8). */
export function applyModelToLastTenSanityBand(
  modelP: number,
  market: Market,
  line: number,
  logs: PlayerGameLog[],
  opts?: { skip?: boolean }
): L10SanityBandResult {
  if (opts?.skip) return { p: modelP, clampDriven: false };
  const hr = lastTenHitRateForSanity(logs, market, line);
  if (hr == null) return { p: modelP, clampDriven: false };
  const lo = Math.max(0, hr - MODEL_L10_SANITY_BAND_PP);
  const hi = Math.min(0.95, hr + MODEL_L10_SANITY_BAND_PP);
  const clampedRaw =
    lo <= 0 + 1e-12
      ? Math.min(hi, modelP)
      : Math.min(hi, Math.max(lo, modelP));
  const clampDriven = Math.abs(clampedRaw - modelP) > 1e-6;
  const clamped = Math.round(clampedRaw * 1000) / 1000;
  return { p: clamped, clampDriven };
}

/** @deprecated Use applyModelToLastTenSanityBand */
export function capModelToLastTenHitRate(
  modelP: number,
  market: Market,
  line: number,
  logs: PlayerGameLog[]
): number {
  return applyModelToLastTenSanityBand(modelP, market, line, logs).p;
}

/** @deprecated Reb floors unified in applyModelToLastTenSanityBand */
export function floorRebModelToLastTenHitRate(
  modelP: number,
  market: Market,
  line: number,
  logs: PlayerGameLog[]
): number {
  return applyModelToLastTenSanityBand(modelP, market, line, logs).p;
}

export function legExemptFromL10HitRateAudit(leg: PickLeg): boolean {
  if (leg.absenceAdjusted) return true;
  if (leg.roleMinutesDropPct != null && Math.abs(leg.roleMinutesDropPct) > 0.06) return true;
  if (leg.returningMostlyWithout) return true;
  for (const r of leg.reasons ?? []) {
    const text = typeof r === "string" ? r : r.text;
    if (isZeroLiftAbsenceHeadline(text)) continue;
    const sample = parseAbsenceStatSample(text);
    if (sample && meaningfulMainPlayAngleLift(sample)) return true;
    if (reasonSkipsL10SanityBand(text)) return true;
  }
  return false;
}

function hitRateFromLegTicks(leg: PickLeg): number | null {
  const ticks = leg.recentTenVsLine?.filter((t) => t !== "na") ?? [];
  if (ticks.length < MODEL_HIT_RATE_AUDIT_MIN_GAMES) return null;
  return ticks.filter((t) => t === "hit").length / ticks.length;
}

export function hitRateGapViolationCountsByMarket(
  picks: PickLeg[],
  logsByPlayer?: Map<string, PlayerGameLog[]>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const leg of picks) {
    if (leg.market === "dd" || leg.market === "td") continue;
    if (legExemptFromL10HitRateAudit(leg)) continue;
    let hr = hitRateFromLegTicks(leg);
    if (hr == null && logsByPlayer?.size) {
      hr = lastTenHitRateForSanity(
        logsByPlayer.get(leg.playerId) ?? [],
        leg.market,
        leg.line
      );
    }
    if (hr == null) continue;
    const gap = leg.probability - hr;
    if (Math.abs(gap) <= MODEL_HIT_RATE_AUDIT_GAP_PP + 1e-9) continue;
    counts[leg.market] = (counts[leg.market] ?? 0) + 1;
  }
  return counts;
}

export function modelHitRateGapViolations(
  picks: PickLeg[],
  logsByPlayer?: Map<string, PlayerGameLog[]>
): HitRateGapViolation[] {
  const out: HitRateGapViolation[] = [];
  for (const leg of picks) {
    if (leg.market === "dd" || leg.market === "td") continue;
    if (legExemptFromL10HitRateAudit(leg)) continue;
    let hr = hitRateFromLegTicks(leg);
    if (hr == null && logsByPlayer?.size) {
      hr = lastTenHitRateForSanity(
        logsByPlayer.get(leg.playerId) ?? [],
        leg.market,
        leg.line
      );
    }
    if (hr == null) continue;
    const sampleGames = leg.recentTenVsLine?.filter((t) => t !== "na").length ?? 0;
    if (sampleGames < MODEL_HIT_RATE_AUDIT_MIN_GAMES && logsByPlayer?.size) {
      const n = lastTenVsLine(
        logsByPlayer.get(leg.playerId) ?? [],
        leg.market,
        leg.line
      ).filter((t) => t !== "na").length;
      if (n < MODEL_HIT_RATE_AUDIT_MIN_GAMES) continue;
    }
    const gap = leg.probability - hr;
    if (Math.abs(gap) > MODEL_HIT_RATE_AUDIT_GAP_PP + 1e-9) {
      out.push({
        playerName: leg.playerName,
        market: leg.market,
        line: leg.line,
        probability: leg.probability,
        hitRateLast10: hr,
        gapPp: Math.round(gap * 1000) / 10,
        sampleGames: Math.max(
          sampleGames,
          lastTenVsLine(
            logsByPlayer?.get(leg.playerId) ?? [],
            leg.market,
            leg.line
          ).filter((t) => t !== "na").length
        ),
      });
      if (out.length >= 12) return out;
    }
  }
  return out;
}

/** Re-clamp offered p after leg-rule discounts (opponent size, pecking, etc.). */
export function reapplyLastTenSanityOnPickLegs(
  picks: PickLeg[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): void {
  for (const leg of picks) {
    if (leg.market === "dd" || leg.market === "td") continue;
    if (legExemptFromL10HitRateAudit(leg)) continue;
    const display = dedupePlayerGameLogsByGameId(
      normalizeLogsForPlayer(logsByPlayer.get(leg.playerId) ?? [])
    );
    let p = leg.probability;
    if (leg.market === "pts") {
      p = ptsFormCorrectedModelP({
        distributionP: p,
        logs: display,
        line: leg.line,
      });
    }
    const band = applyModelToLastTenSanityBand(p, leg.market, leg.line, display);
    if (Math.abs(band.p - leg.probability) <= 1e-6 && !band.clampDriven) continue;
    leg.probability = band.p;
    leg.modelProbability = band.p;
    if (band.clampDriven) {
      leg.l10BandClampDriven = true;
      leg.tags = (leg.tags ?? []).filter((t) => t !== "Value");
    }
    syncLegFairTakeAt(leg);
  }
  enforceMonotonicModelProbabilities(picks, { syncFair: true });
}

/** Enforce non-increasing model P as lines rise (same player + market). */
export function enforceMonotonicModelProbabilities(
  picks: PickLeg[],
  opts?: { minEdge?: number; syncFair?: boolean }
): void {
  const groups = new Map<string, PickLeg[]>();
  for (const p of picks) {
    const key = `${p.playerId}|${p.market}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }
  for (const legs of groups.values()) {
    const sorted = [...legs].sort((a, b) => a.line - b.line);
    let prevP = 1;
    for (const leg of sorted) {
      const raw = leg.modelProbability ?? leg.probability;
      const fixedMp = Math.min(raw, prevP);
      leg.modelProbability = Math.round(fixedMp * 1000) / 1000;
      if (leg.preBlendModelProbability != null) {
        leg.preBlendModelProbability = Math.round(Math.min(leg.preBlendModelProbability, prevP) * 1000) / 1000;
      }
      const fixedP = Math.min(leg.probability, fixedMp, prevP);
      leg.probability = Math.round(fixedP * 1000) / 1000;
      prevP = leg.probability;
      if (opts?.syncFair !== false) {
        syncLegFairTakeAt(leg, opts?.minEdge ?? DEFAULT_MIN_EDGE_FAIR);
      }
      if (!legEligibleForPublishedValue(leg)) {
        stripPublishedValueFromLeg(leg);
      } else if (leg.bestPrice == null || leg.bestPrice + 1e-9 < leg.takeAt) {
        stripPublishedValueFromLeg(leg);
        leg.tags = (leg.tags ?? []).filter(
          (t) => t !== "Check prices" && t !== "Check price"
        );
      }
    }
  }
}