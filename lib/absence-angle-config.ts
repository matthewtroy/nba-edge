/** Shared thresholds for absence angle engine (tags, projection, strength). */
export const ABSENCE_ANGLE_THRESHOLDS = {
  minAbsentUsualMinutes: 15,
  minAbsentPlayShare: 0.5,
  minWithoutGamesLow: 2,
  minWithoutGamesHigh: 5,
  minBeneficiaryMinutesWithout: 18,
  maxBeneficiaryMinutes: 40,
  longTermMissedGames: 3,
  maxAbsencePp: 0.25,
  /** R1: promoted without absent — started 2 of last 2 or 28+ avg min */
  r1PromotedMin: 28,
  r1StartedOfLast2: 2,
  /** Volume lift gates (per-minute or delta vs with-sample) */
  minRebLift: 0.08,
  minPtsUsageLift: 0.12,
  minAstLift: 0.06,
  minThreesLift: 0.04,
  minMinutesLift: 2.5,
  minFgaLift: 0.15,
  minFtaLift: 0.06,
  min3paLift: 0.05,
  /** Outcome stat lift must pair with volume (relaxed ratios) */
  ptsRequiresFgaOrUsage: true,
  threesRequires3pa: true,
  astRequiresPotAstOrUsage: true,
  rebRequiresRebChancesOrMin: true,
  /** Confidence sample */
  confidenceLowGames: 2,
  confidenceHighGames: 5,
  /** Strength */
  strengthVolumeWeight: 0.45,
  strengthConfidenceWeight: 0.35,
  strengthRecencyWeight: 0.2,
  trackingLiftWeight: 1.25,
} as const;

/**
 * Master switch: absence tags + final-step model projection.
 * Default false until step-11 backtest shows engine-tagged ROI ≥ legacy R2–R4 (first rung $1.50+).
 */
/** Step-11 PIT (38 slates, first rung $1.50+): engine −8.9% vs legacy −14.0%; no ≥800-leg threshold beats legacy. */
export const ABSENCE_ANGLE_ENGINE_DEFAULT = false;

/** When set, step-11 backtest found min strength + without-sample gate beating legacy at ≥800 legs. */
export const ABSENCE_ANGLE_ENGINE_ROLLOUT: {
  minStrength: number;
  minWithoutGames: number;
} | null = null;

let absenceAngleOverride: boolean | null = null;

export function setAbsenceAngleEngineOverride(v: boolean | null): void {
  absenceAngleOverride = v;
}

export function absenceAngleEngineEnabled(): boolean {
  return absenceAngleOverride ?? ABSENCE_ANGLE_ENGINE_DEFAULT;
}

/** @deprecated use absenceAngleEngineEnabled */
export function absenceProjectionAdjustEnabled(): boolean {
  return absenceAngleEngineEnabled();
}

export function setAbsenceProjectionAdjustOverride(v: boolean | null): void {
  setAbsenceAngleEngineOverride(v);
}