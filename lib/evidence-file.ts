import type { EvidenceBucket, EvidenceBucketRow } from "./angle-history-mapper.js";

export const EVIDENCE_DIR = "evidence";

export type EvidenceBucketTotals = {
  legs: number;
  hits: number;
  hitRate: number;
  avgModelP: number;
  roi: number;
  clvSamples: number;
  clvAvg: number;
};

export interface SlateEvidenceFile {
  slateDate: string;
  writtenAt: string;
  pitOk: boolean;
  pitViolations: string[];
  legCount: number;
  note: string;
  valueOnly: Record<EvidenceBucket, Omit<EvidenceBucketTotals, "clvSamples" | "clvAvg">>;
  combined: Record<EvidenceBucket, EvidenceBucketTotals>;
  byMarket: EvidenceBucketRow[];
}

export interface EvidenceSummaryFile {
  updatedAt: string;
  slateCount: number;
  legCount: number;
  slates: string[];
  note: string;
  valueOnly: Record<EvidenceBucket, Omit<EvidenceBucketTotals, "clvSamples" | "clvAvg">>;
  combined: Record<EvidenceBucket, EvidenceBucketTotals>;
  byMarket: EvidenceBucketRow[];
}

export function emptyEvidenceBucketTotals(): EvidenceBucketTotals {
  return {
    legs: 0,
    hits: 0,
    hitRate: 0,
    avgModelP: 0,
    roi: 0,
    clvSamples: 0,
    clvAvg: 0,
  };
}

export function emptyValueOnlyBuckets(): Record<
  EvidenceBucket,
  Omit<EvidenceBucketTotals, "clvSamples" | "clvAvg">
> {
  return {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    MATCHUP_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    PRICE_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
  };
}