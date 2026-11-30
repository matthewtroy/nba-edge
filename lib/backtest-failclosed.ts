import type { BacktestArmMetrics } from "./backtest-file.js";

export const ODDS_COVERAGE_MIN = 0.7;
export const OFFICIAL_BETS_PER_SLATE_MAX = 12;
export const VALUE_LEG_ROI_SUSPECT = 0.3;

const MAE_OVERALL_MAX = 5.5;
const MAE_BENEFICIARIES_MAX = 7.0;

export type BacktestDecisionInput = {
  live: BacktestArmMetrics;
  experimental: BacktestArmMetrics;
  oddsCoveragePct: number;
  armsDiffer: boolean;
  maxOfficialBetsPerSlate: number;
  suspectLiveValueRoi: boolean;
  suspectExpValueRoi: boolean;
};

/** One-SE allowance on a rate/mean difference (conservative floor). */
function oneSeAllowance(sample: number, scale = 1): number {
  const n = Math.max(sample, 2);
  return Math.max(0.01, scale / Math.sqrt(n));
}

export function armsSelectionFingerprintsDiffer(
  liveByDate: Record<string, string>,
  expByDate: Record<string, string>
): boolean {
  const dates = new Set([...Object.keys(liveByDate), ...Object.keys(expByDate)]);
  for (const d of dates) {
    if ((liveByDate[d] ?? "") !== (expByDate[d] ?? "")) return true;
  }
  return false;
}

export function valueLegRoiSuspect(roi: number): boolean {
  return Math.abs(roi) > VALUE_LEG_ROI_SUSPECT;
}

export function decideExperimentalCard(
  input: BacktestDecisionInput
): { experimentalCard: boolean; reason?: string } {
  const { live, experimental: exp } = input;

  if (input.oddsCoveragePct < ODDS_COVERAGE_MIN) {
    return {
      experimentalCard: false,
      reason: `Odds coverage ${(input.oddsCoveragePct * 100).toFixed(0)}% below ${ODDS_COVERAGE_MIN * 100}% threshold`,
    };
  }
  if (!input.armsDiffer) {
    return {
      experimentalCard: false,
      reason: "LIVE and EXPERIMENTAL produced identical official-card selections on every slate",
    };
  }
  if (input.maxOfficialBetsPerSlate > OFFICIAL_BETS_PER_SLATE_MAX) {
    return {
      experimentalCard: false,
      reason: `Official bets per slate exceeds ${OFFICIAL_BETS_PER_SLATE_MAX} (max ${input.maxOfficialBetsPerSlate})`,
    };
  }
  if (input.suspectLiveValueRoi || input.suspectExpValueRoi) {
    const which = [
      input.suspectLiveValueRoi ? `LIVE ROI ${live.valueLegRoi.toFixed(3)}` : "",
      input.suspectExpValueRoi ? `EXP ROI ${exp.valueLegRoi.toFixed(3)}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    return {
      experimentalCard: false,
      reason: `Suspect value-leg ROI (|roi|>${VALUE_LEG_ROI_SUSPECT}): ${which}`,
    };
  }

  const maeOk =
    exp.maeOverall <= MAE_OVERALL_MAX && exp.maeBeneficiaries <= MAE_BENEFICIARIES_MAX;
  if (!maeOk) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL MAE out of band (overall ${exp.maeOverall.toFixed(2)}, ben ${exp.maeBeneficiaries.toFixed(2)}; targets ≤${MAE_OVERALL_MAX}/${MAE_BENEFICIARIES_MAX})`,
    };
  }
  const roiSe = oneSeAllowance(Math.max(live.valueLegSample, exp.valueLegSample));
  const pnlSe = oneSeAllowance(Math.max(live.officialBets, exp.officialBets), 2);
  if (exp.valueLegRoi < live.valueLegRoi - roiSe) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL value ROI ${exp.valueLegRoi.toFixed(3)} worse than LIVE ${live.valueLegRoi.toFixed(3)} by more than one SE (${roiSe.toFixed(3)})`,
    };
  }
  if (exp.officialPnlUnits < live.officialPnlUnits - pnlSe) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL official P&L ${exp.officialPnlUnits.toFixed(1)}u worse than LIVE ${live.officialPnlUnits.toFixed(1)}u by more than one SE (${pnlSe.toFixed(2)})`,
    };
  }
  return { experimentalCard: true };
}