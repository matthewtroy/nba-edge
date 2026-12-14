import type { LegReason, LegSignals, PickLeg } from "./types.js";
import type { LegSheetBoxScore } from "./leg-sheet-stats.js";

/** One row per leg in picks-index.json (list + filter + sort). */
export interface PickIndexLeg {
  id: string;
  gameId: string;
  team: string;
  opponent: string;
  playerId: string;
  playerName: string;
  headshotUrl: string;
  market: PickLeg["market"];
  line: number;
  probability: number;
  modelProbability?: number;
  fairPrice: number;
  takeAt: number;
  bestPrice?: number;
  bestBookie?: string;
  bookiePrices?: Record<string, number>;
  tags: string[];
  /** Truncated display line (~72 chars max in bundle). */
  reasonLine?: string;
  blowoutRisk?: boolean;
  questionable?: boolean;
  starterEligible?: boolean;
  legTier?: PickLeg["legTier"];
  feedLineNote?: string;
  confluence?: number;
  negativeRuleExcluded?: boolean;
  formGuardExcluded?: boolean;
}

export interface PicksPlayerShared {
  lastTenBoxScores?: LegSheetBoxScore[];
  lastTenStatValues?: (number | null)[];
  lastTenOpponentAbbrevs?: string[];
  lastTenGameDates?: string[];
  recentTenVsLine?: ("hit" | "miss" | "na")[];
  seasonAvg?: PickLeg["seasonAvg"];
  lastFiveAvg?: PickLeg["lastFiveAvg"];
  q1Last10HitRate?: number;
  q1SeasonHitAtLine?: PickLeg["q1SeasonHitAtLine"];
}

export interface PicksPlayerLegDetail {
  reasons: LegReason[];
  recentVsLine?: ("hit" | "miss" | "na")[];
  adminNotes?: string[];
  signals?: LegSignals;
}

export interface PicksPlayersFile {
  v: 1;
  shared: Record<string, PicksPlayerShared>;
  legs: Record<string, PicksPlayerLegDetail>;
}

const INDEX_KEYS = new Set<keyof PickIndexLeg>([
  "id",
  "gameId",
  "team",
  "opponent",
  "playerId",
  "playerName",
  "headshotUrl",
  "market",
  "line",
  "probability",
  "modelProbability",
  "fairPrice",
  "takeAt",
  "bestPrice",
  "bestBookie",
  "bookiePrices",
  "tags",
  "reasonLine",
  "blowoutRisk",
  "questionable",
  "starterEligible",
  "legTier",
  "feedLineNote",
  "confluence",
  "negativeRuleExcluded",
  "formGuardExcluded",
]);

function truncateReasonLine(line: string | undefined): string | undefined {
  if (!line) return undefined;
  const t = line.trim();
  if (t.length <= 72) return t;
  return `${t.slice(0, 69)}…`;
}

function pickIndexLeg(leg: PickLeg): PickIndexLeg {
  const row = {} as PickIndexLeg;
  for (const key of INDEX_KEYS) {
    const v = leg[key];
    if (v === undefined || v === false) continue;
    if (key === "modelProbability" && Math.abs((v as number) - leg.probability) < 0.0005) {
      continue;
    }
    (row as unknown as Record<string, unknown>)[key] = v;
  }
  row.tags = leg.tags ?? [];
  row.headshotUrl = "";
  row.reasonLine = truncateReasonLine(leg.reasonLine);
  if (row.bookiePrices && !Object.keys(row.bookiePrices).length) delete row.bookiePrices;
  return row;
}

function sharedFromLeg(leg: PickLeg): PicksPlayerShared {
  const shared: PicksPlayerShared = {};
  if (leg.lastTenBoxScores?.length) shared.lastTenBoxScores = leg.lastTenBoxScores;
  if (leg.lastTenStatValues?.length) shared.lastTenStatValues = leg.lastTenStatValues;
  if (leg.lastTenOpponentAbbrevs?.length) {
    shared.lastTenOpponentAbbrevs = leg.lastTenOpponentAbbrevs;
  }
  if (leg.lastTenGameDates?.length) shared.lastTenGameDates = leg.lastTenGameDates;
  if (leg.recentTenVsLine?.length) shared.recentTenVsLine = leg.recentTenVsLine;
  if (leg.seasonAvg) shared.seasonAvg = leg.seasonAvg;
  if (leg.lastFiveAvg) shared.lastFiveAvg = leg.lastFiveAvg;
  if (leg.q1Last10HitRate != null) shared.q1Last10HitRate = leg.q1Last10HitRate;
  if (leg.q1SeasonHitAtLine) shared.q1SeasonHitAtLine = leg.q1SeasonHitAtLine;
  return shared;
}

export function buildPicksViewerFiles(picks: PickLeg[]): {
  index: PickIndexLeg[];
  players: PicksPlayersFile;
} {
  const players: PicksPlayersFile = { v: 1, shared: {}, legs: {} };
  const index: PickIndexLeg[] = [];
  for (const leg of picks) {
    index.push(pickIndexLeg(leg));
    if (!players.shared[leg.playerId]) {
      const s = sharedFromLeg(leg);
      if (Object.keys(s).length) players.shared[leg.playerId] = s;
    }
    const detail: PicksPlayerLegDetail = { reasons: leg.reasons ?? [] };
    if (leg.recentVsLine?.length) detail.recentVsLine = leg.recentVsLine;
    if (leg.adminNotes?.length) detail.adminNotes = leg.adminNotes;
    if (leg.signals && Object.keys(leg.signals).length) detail.signals = leg.signals;
    players.legs[leg.id] = detail;
  }
  return { index, players };
}

export function hydratePickLeg(
  row: PickIndexLeg,
  players: PicksPlayersFile | null | undefined
): PickLeg {
  const shared = players?.shared[row.playerId] ?? {};
  const detail = players?.legs[row.id] ?? { reasons: [] };
  return {
    ...shared,
    ...row,
    reasons: detail.reasons ?? [],
    recentVsLine: detail.recentVsLine,
    adminNotes: detail.adminNotes,
    signals: detail.signals,
    tags: row.tags ?? [],
    headshotUrl: "",
  } as PickLeg;
}

export function hydratePickIndex(
  rows: PickIndexLeg[],
  players: PicksPlayersFile | null | undefined
): PickLeg[] {
  return rows.map((r) => hydratePickLeg(r, players));
}

/** Merge player detail onto an already-hydrated or partial leg (leg sheet expand). */
export function overlayPlayerDetailOnLeg(
  leg: PickLeg,
  players: PicksPlayersFile | null | undefined
): PickLeg {
  if (!players) return leg;
  const shared = players.shared[leg.playerId];
  const detail = players.legs[leg.id];
  if (!shared && !detail) return leg;
  return {
    ...shared,
    ...leg,
    reasons: detail?.reasons?.length ? detail.reasons : leg.reasons,
    recentVsLine: detail?.recentVsLine ?? leg.recentVsLine,
    adminNotes: detail?.adminNotes ?? leg.adminNotes,
    signals: detail?.signals ?? leg.signals,
  };
}