import type { OfficialCardMeta } from "./official-card-time.js";
import type { LegReason } from "./leg-reason-types.js";
import type { CardTier, StoredCardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";
export type { OfficialCardMeta } from "./official-card-time.js";
export type { LegReason, LegReasonType } from "./leg-reason-types.js";

export type InjuryStatus = "Out" | "Doubtful" | "Questionable" | "Probable" | "Available";

export type Market =
  | "pts"
  | "reb"
  | "ast"
  | "3pm"
  | "q1pts"
  | "q1reb"
  | "q1ast"
  | "dd"
  | "td";

export interface SlateGame {
  id: string;
  startTime: string;
  startTimeSydney: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId: string;
  awayTeamId: string;
  spread?: number;
  total?: number;
  /** Median AU consensus from Odds API (preferred over ESPN). */
  consensusSpread?: number;
  consensusTotal?: number;
  consensusLinesAt?: string;
  homeB2B: boolean;
  awayB2B: boolean;
  status: string;
  /** When the scoreboard first reported this game final. Scout opens at this time. */
  finalAt?: string;
}

export interface InjuryTeammateEffect {
  playerId: string;
  playerName: string;
  stat: "pts" | "reb" | "ast" | "threes";
  /** Signed modeled delta vs baseline (same shrinkage as redistribution). */
  delta: number;
}

export interface InjuryEntry {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  gameId: string;
  status: InjuryStatus;
  source: string;
  updatedAt: string;
  /** Official NBA report release time (from PDF URL); wins over ESPN updatedAt when newer. */
  reportTime?: string;
  /** When this row's status last changed (never bumped on no-change sweeps). */
  statusChangedAt?: string;
  /** First time this player appeared on the injury report for this slate window. */
  firstObservedAt?: string;
  /** Teammate stat shifts when this player is Out/Doubtful (pipeline-published). */
  teammateEffects?: InjuryTeammateEffect[];
  /** Admin UI only — e.g. missing from parsed official report. */
  adminFlags?: string[];
}

export type SignalKey = "PRICE" | "MATCHUP" | "FORM" | "ANGLE";

export interface LegSignalDetail {
  active: boolean;
  /** Short numeric label for UI, e.g. "L10 70%" */
  label?: string;
}

export type LegSignals = Partial<Record<SignalKey, LegSignalDetail>> & {
  context?: Record<string, string>;
  unavailable?: string[];
};

export interface PickLeg {
  id: string;
  gameId: string;
  team: string;
  opponent: string;
  playerId: string;
  playerName: string;
  headshotUrl: string;
  market: Market;
  line: number;
  probability: number;
  /** Raw model probability before market blend */
  modelProbability?: number;
  /** Implied or borrowed market probability used in blend */
  marketProbability?: number;
  fairPrice: number;
  takeAt: number;
  bestPrice?: number;
  bestBookie?: string;
  bookiePrices?: Record<string, number>;
  oddsPulledAt?: string;
  tags: string[];
  reasons: LegReason[];
  recentVsLine?: ("hit" | "miss" | "na")[];
  /** Last 10 games Q1 hit rate at this line (starters with ESPN Q1 splits). */
  q1Last10HitRate?: number;
  /** Season Q1 clears at this line (numerator/denominator). */
  q1SeasonHitAtLine?: { hits: number; total: number };
  recentTenVsLine?: ("hit" | "miss" | "na")[];
  /** Raw stat values for last-10 chart (most recent first). */
  lastTenStatValues?: (number | null)[];
  /** Opponent labels under last-10 bars (MEM / @BOS), aligned to recentTenVsLine. */
  lastTenOpponentAbbrevs?: string[];
  /** Game dates (YYYY-MM-DD) under last-10 bars, aligned to recentTenVsLine. */
  lastTenGameDates?: string[];
  /** Last 10 box-score rows for leg sheet Stats tab. */
  lastTenBoxScores?: import("./leg-sheet-stats.js").LegSheetBoxScore[];
  questionable?: boolean;
  boardsShared?: boolean;
  b2b?: boolean;
  blowoutRisk?: boolean;
  ageB2B?: boolean;
  projectedMinutes?: number;
  /** ESPN boxscore 4/5 starts + 24+ projected min (same as starterEligible). */
  starter?: boolean;
  starterEligible?: boolean;
  /** Step 4b: PRICE+MATCHUP+FORM+ANGLE count (0–4). */
  confluence?: number;
  signals?: LegSignals;
  /** Grey one-liner under name (~70 chars, numbers only). */
  reasonLine?: string;
  /** Feed priced a different rung (e.g. reb 5+ → 6+). */
  feedLineNote?: string;
  /** Model p after matchup tweak, before market blend */
  preBlendModelProbability?: number;
  /** Shadow matchup p (±4pp); not used for cards when MATCHUP_ENABLED=false */
  probabilityMatchupShadow?: number;
  matchupDeltaPp?: number;
  formGuardExcluded?: boolean;
  /** Opponent size, pecking discount, etc. — hidden from Picks list, no card reason copy. */
  negativeRuleExcluded?: boolean;
  seasonAvg?: { pts: number; reb: number; ast: number; threes: number };
  lastFiveAvg?: { pts: number; reb: number; ast: number; threes: number };
  /** Frozen at publish; recompute live only when absent. */
  legTier?: import("./leg-tier.js").StoredLegTier;
  /** Best AU price stamped at ~evening publish (CLV open). */
  openPrice?: number;
  closingPrice?: number;
  closingBestPrice?: number;
  closingBestBookie?: string;
  closingAt?: string;
  /** Admin-only notes (e.g. price outlier); never changes EV or gates. */
  adminNotes?: string[];
  /** Modeled minutes drop from no-history returner (0–1). */
  roleMinutesDropPct?: number;
  /** Block supportive form/avg when true (stats mostly without returner). */
  returningMostlyWithout?: boolean;
  /** Model p before teammate-absence projection (same line). */
  preAbsenceProbability?: number;
  /** Published p moved by L10 sanity band clamp/floor (suppress value + contingent alerts). */
  l10BandClampDriven?: boolean;
  /** Log-based with/without blend applied for tonight's outs. */
  absenceAdjusted?: boolean;
  /** Count of beneficiary games without the absent teammate(s). */
  withoutSampleGames?: number;
  /** Q/D/GTD usage-sharer blocks Main Play / Double Up / Booster unless priced for them playing. */
  questionableUsageBlocked?: boolean;
  /** Head-to-head vs tonight's opponent (current + prior season). */
  h2hVsOpp?: { meetings: number; hits: number; statAvg: number; minutesAvg: number };
  /** Leg sheet one-liner for H2H (includes average minutes). */
  h2hSheetLine?: string;
  /** Frozen at pricing for calibration (effective n, weight). */
  h2hSnapshot?: import("./h2h-leg.js").H2hPublishSnapshot;
}

export type MultiType =
  | "mainPlay"
  | "doubleUp"
  | "booster"
  | "q1Multi"
  | "crossGameSgm"
  | "boostSgm"
  | "longshot";

export interface MultiNotBuilt {
  type: MultiType;
  label: string;
  variant?: string;
  reason: string;
  /** Players on the attempted multi when dropped post-build (exposure/gate/clash). */
  players?: string[];
}

export interface MultisJson {
  bets: MultiBet[];
  notBuilt: MultiNotBuilt[];
}

export type CrossGameGroupStatus = "included" | "excluded";

export interface CrossGameSgmGroup {
  gameId: string;
  status: CrossGameGroupStatus;
  legs: string[];
  excludedReason?: string;
}

export interface MultiBet {
  type: MultiType;
  label: string;
  legs: string[];
  combinedProbability: number;
  combinedFairPrice: number;
  combinedTakeAt: number;
  /** Cross-game SGM: every slate game with included legs or excluded reason. */
  crossGameGroups?: CrossGameSgmGroup[];
  /** @deprecated use bestBookieTotal */
  combinedBestPrice?: number;
  /** @deprecated use bestBookie */
  combinedBestBookie?: string;
  /** Bookie used when the builder priced the combo (range/eligibility source). */
  buildBookie?: string;
  buildBookieTotal?: number;
  bestBookie?: string;
  bestBookieTotal?: number;
  bookieTotals?: Record<string, number>;
  summary: string;
  variant?: string;
  smallSlateNote?: boolean;
  /** Frozen at official publish; 0.05u bands from combined price. */
  stakeUnits?: number;
  /** Frozen at publish from leg tiers on this bookie. */
  cardTier?: StoredCardTier;
}

export type SourceHealth = "ok" | "stale" | "failed" | "paused";

export interface OfficialReportMeta {
  url: string;
  reportTime: string;
  rowsParsed: number;
  rowsMatchedToSlate: number;
}

export interface MetaJson {
  lastUpdated: string;
  oddsLastPulled?: string;
  sources: Record<string, SourceHealth | string>;
  slateSize: number;
  smallSlate?: boolean;
  officialCard?: OfficialCardMeta;
  whatChanged?: string[];
  nbaOfficialUrl?: string;
  nbaOfficialLastTriedUrl?: string;
  officialReport?: OfficialReportMeta;
  /** Admin Home when official PDF parsed but zero slate roster matches */
  officialReportUnapplied?: string;
  oddsCoverageNote?: string;
  pricedLegCounts?: Record<string, { total: number; priced: number }>;
  oddsAttachWarnings?: string[];
  gateViolations?: string[];
  injuryImpactLog?: string[];
  q1ExclusionLog?: string[];
  signalUnavailable?: string[];
  topConfluenceLegs?: { player: string; market: string; line: number; confluence: number; reasonLine?: string }[];
  mainPlayConfluenceRelaxed?: boolean;
  mainPlayNotes?: string[];
  slateTipDate?: string;
  slatePublicationStatus?: "draft" | "official" | "locked_at_tip";
  slateStatusLabel?: string;
  /** Per-game when odds budget skipped pull (UI reads later; JSON only). */
  gameOddsLabels?: Record<string, string>;
  /** Per-game cached price timestamp label (Sydney), JSON only. */
  gameOddsPriceAge?: Record<string, string>;
  modelSanityFailures?: number;
  modelSanityChecked?: number;
  formGuardExcludedCount?: number;
  /** Pre-tip injury rows captured when games start (badge freeze seed). */
  injuriesAtTip?: InjuryEntry[];
  /** Pre-tip reason lines captured when games start (display freeze). */
  reasonsAtTip?: ReasonAtTipSnapshot[];
  /** Data-branch commit (before first tip) that started-game legs are frozen to. */
  reasonsFrozenFrom?: ReasonsFrozenFrom;
  /** Why publish_now / 9pm scheduled skipped official card (admin visibility). */
  publishSkipReason?: string;
  probedGames?: { homeTeam: string; awayTeam: string; hasProps: boolean; eventId?: string }[];
  publishCheckedAt?: string;
  q1MarketsEnabled?: boolean;
  q1MarketsBookies?: string[];
  q1MarketsNote?: string;
  /** Admin: per-quarter game-log / settle source not wired. */
  q1GameLogDataNote?: string;
  /** Admin scout draft on data branch (never official publish). */
  draftCard?: { slateDate: string; scoutedAt: string; draft: true };
  /** Post-model spot checks (admin). */
  spotCheck?: {
    ranAt: string;
    passCount: number;
    failCount: number;
    checks: Record<string, { pass: boolean; why: string }>;
  };
}

export interface ReasonsFrozenFrom {
  commit: string;
  committedAt: string;
  firstTipAt: string;
}

export interface ReasonAtTipSnapshot {
  id: string;
  gameId: string;
  reasons: import("./leg-reason-types.js").LegReason[];
  reasonLine?: string;
}

export interface HistoryLeg {
  id: string;
  date: string;
  probability: number;
  playerId?: string;
  gameId?: string;
  market?: Market;
  line?: number;
  result?: "hit" | "miss" | "void" | "won" | "lost" | "pending" | "partial";
  gradedAt?: string;
}

export interface HistoryMulti {
  id: string;
  type: MultiType;
  date: string;
  legIds: string[];
  result?: "hit" | "miss" | "partial";
  gradedAt?: string;
}

export interface CalibrationBucket {
  range: string;
  expected: number;
  actual: number;
  count: number;
}

export interface HistoryJson {
  legs: HistoryLeg[];
  multis: HistoryMulti[];
  calibration: CalibrationBucket[];
}

export type GameLogSource = "espn" | "boxscore";

export type GameLogSuspectStat = "pts" | "q1pts" | "q1reb" | "q1ast";

/** Rate / display math only — use statValue for L10 and model samples. */
export function coalescePts(pts: number | null | undefined): number {
  return pts ?? 0;
}

export interface PlayerGameLog {
  gameId: string;
  minutes: number;
  /** null when boxscore ingest missing or unresolved suspect pts */
  pts: number | null;
  reb: number;
  ast: number;
  threes: number;
  q1Pts?: number | null;
  q1Reb?: number | null;
  q1Ast?: number | null;
  date: string;
  teamId?: string;
  opponentTeamId?: string;
  opponent?: string;
  isHome?: boolean;
  fga?: number;
  fg3a?: number;
  fta?: number;
  turnovers?: number;
  /** ESPN player endpoint vs league boxscore backfill */
  source?: GameLogSource;
  /** ESPN game-summary boxscore `starter` flag when known. */
  started?: boolean;
  /** Stats excluded from L10 / model after ingest validation */
  suspectStats?: GameLogSuspectStat[];
}

export interface PlayerProfile {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  position: string;
  age?: number;
  headshotUrl: string;
  seasonAvgMinutes: number;
  gameLogs: PlayerGameLog[];
}

export interface NotificationPrefs {
  enabled: boolean;
  types: Record<string, boolean>;
  /** When false, quiet-hour window is ignored entirely. */
  quietHoursEnabled?: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  timezone: string;
}

export interface AppSettings {
  targetProfit: number;
  minEdge: number;
  showQ1Bets: boolean;
  showLongshots: boolean;
  /** Primary bookie for manual / API line (bet365 has no feed) */
  myBookie: string;
  notifications?: NotificationPrefs;
}

export const AU_BOOKMAKERS = [
  "bet365",
  "Sportsbet",
  "TAB",
  "TABtouch",
  "Ladbrokes",
  "Neds",
  "PointsBet",
  "Unibet",
  "Betr",
  "Picklebet",
  "Bet Right",
] as const;