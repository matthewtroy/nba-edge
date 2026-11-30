import type { EvidenceBucketTotals } from "./evidence-file.js";

export const BACKTEST_LATEST_POINTER = "evidence/backtest-latest.json";

export interface BacktestArmMetrics {
  label: "LIVE" | "EXPERIMENTAL";
  valueLegRoi: number;
  valueLegHitRate: number;
  valueLegSample: number;
  officialPnlUnits: number;
  officialBets: number;
  maeOverall: number;
  maeBeneficiaries: number;
}

export interface BacktestHistoryFile {
  from: string;
  to: string;
  writtenAt: string;
  slates: string[];
  live: BacktestArmMetrics;
  experimental: BacktestArmMetrics;
  decision: {
    experimentalCard: boolean;
    reason?: string;
  };
  combined: Record<string, EvidenceBucketTotals>;
}

export interface BacktestLatestPointer {
  file: string;
  writtenAt: string;
  from: string;
  to: string;
}