import type { H2hCalibrationBucketRow } from "./h2h-calibration.js";
import type { CalibrationBucket, MultiNotBuilt } from "./types.js";
import type { SettledLegRow } from "./settle-core.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { ValueLegRow } from "./value-leg-track.js";
import type { FrozenGamesSgmNotBuilt, GamesSgmBetRow } from "./games-sgm-freeze.js";
import type { PicksTabResultsBlock } from "./picks-tab-freeze.js";
import type { ClosingLineResults } from "./clv-aggregate.js";

export interface StatRow {
  won: number;
  lost: number;
  void: number;
  staked: number;
  profit: number;
  roi: number | null;
}

/** Per-slate not-built rows from official-card.json (Results UI). */
export interface SlateNotBuiltRow {
  slateDate: string;
  notBuilt: MultiNotBuilt[];
  gamesSgmNotBuilt: FrozenGamesSgmNotBuilt[];
}

export interface ResultsSlice {
  updatedAt: string;
  /** When set and matching `GRADER_VERSION`, frozen settle slices stay frozen. */
  graderVersion?: string;
  /** Official card + Games SGM notBuilt rows, newest slate first. */
  notBuiltBySlate?: SlateNotBuiltRow[];
  official: {
    record: StatRow & { bets: number };
    byBetType: Record<string, StatRow & { bets: number }>;
    last14d: { date: string; bets: OfficialBetRow[] }[];
    bets: OfficialBetRow[];
    legs: SettledLegRow[];
  };
  valueLegs: {
    record: StatRow & {
      legs: number;
      hitRate: number | null;
      avgPrice: number | null;
      beatMarket: number | null;
    };
    byMarket: Record<string, StatRow & { legs: number }>;
    byEdgeBand: Record<string, StatRow & { legs: number }>;
    byAngle: Record<string, StatRow & { legs: number }>;
    byPriceBand: Record<string, StatRow & { legs: number }>;
    legs: ValueLegRow[];
  };
  model: {
    calibration: CalibrationBucket[];
    brierLive: number | null;
    brierShadow: number | null;
    tagHitRates: Record<string, { hits: number; total: number }>;
    h2hCalibration?: H2hCalibrationBucketRow[];
  };
  gradedLegs: GradedProjectionLeg[];
  /** Games-tab SGMs frozen at publish, settled per price filter. */
  gamesSgm?: { bets: GamesSgmBetRow[] };
  /** Picks-tab priced legs frozen at publish (≥$1.50), separate from Value Singles. */
  picksTab?: PicksTabResultsBlock;
  closingLine?: ClosingLineResults;
  recordStartSlate?: string;
  mainPlayRecord?: {
    earlierSystemBets: number;
    recordedProfit: number;
    exactLineProfit: number;
  };
  impliedTeamTotalCorrelation?: { n: number; correlation: number | null };
}

/** Root aggregate written to public/data/results.json */
export type ResultsJson = ResultsSlice;