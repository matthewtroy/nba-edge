import type { EvidenceBucketTotals } from "./evidence-file.js";
import type { LegTier } from "./leg-tier.js";
import type { BacktestBucketViews } from "./backtest-scoring.js";

export const BACKTEST_LATEST_POINTER = "evidence/backtest-latest.json";
export const BACKTEST_STATUS_FILE = "evidence/backtest-status.json";

export type BacktestStatusFile = {
  writtenAt: string;
  from: string;
  to: string;
  status: string;
  gamesCovered: number;
  gamesTotal: number;
  oddsCoveragePct: number;
};

export interface BacktestArmMetrics {
  label: "LIVE" | "EXPERIMENTAL" | "PLAYBOOK";
  valueLegRoi: number;
  valueLegHitRate: number;
  valueLegSample: number;
  unpricedExcluded: number;
  officialPnlUnits: number;
  officialBets: number;
  maeOverall: number;
  maeBeneficiaries: number;
  maxOfficialBetsOnSlate: number;
  selectionByDate: Record<string, string>;
  buckets: BacktestBucketViews;
}

export interface BacktestDecisionMeta {
  experimentalCard: boolean;
  reason?: string;
  oddsCoveragePct?: number;
  armsDiffer?: boolean;
  gamesCovered?: number;
  gamesTotal?: number;
  playbookCardAdmin?: boolean;
}

export interface BacktestHistoryFile {
  from: string;
  to: string;
  writtenAt: string;
  slates: string[];
  live: BacktestArmMetrics;
  experimental: BacktestArmMetrics;
  playbook?: BacktestArmMetrics;
  decision: BacktestDecisionMeta;
  playbookDecision?: { playbookCardAdmin: boolean; reason?: string };
  combined: Record<string, EvidenceBucketTotals>;
  note?: string;
  placebos?: { pass: boolean; checks: { id: string; pass: boolean; detail: string }[] };
  baselineBuckets?: {
    bucket: string;
    legs: number;
    hits: number;
    hitRate: number;
    roi: number;
    medianPrice: number;
  }[];
}

export interface BacktestLatestPointer {
  file: string;
  writtenAt: string;
  from: string;
  to: string;
}

export type BacktestArmSummaryRow = {
  label: string;
  officialBets: number;
  officialPnlUnits: number;
  valueLegs: number;
  valueLegRoi: number;
  valueLegHitRate: number;
  unpricedExcluded: number;
  maeOverall: number;
  maeBeneficiaries: number;
  officialCardLegs: number;
  allPicksLegs: number;
  byTier: Record<LegTier, number>;
};