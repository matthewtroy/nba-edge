export const SWEEP_META_FILE = "sweep-meta.json";

/** Max time one sweep holds the cross-workflow lock (pipeline + injury-sweep). */
export const SWEEP_LOCK_MS = 14 * 60 * 1000;

export type SweepMetaSource = "injury-sweep" | "pipeline";

export interface SweepMetaFile {
  lastSweepAt: string;
  lastSource: SweepMetaSource;
  sweepLockUntil?: string;
  sweepLockHolder?: SweepMetaSource;
}