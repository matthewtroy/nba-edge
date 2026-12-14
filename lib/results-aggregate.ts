import { aggregateH2hCalibrationBuckets } from "./h2h-calibration.js";
import { computeCalibration } from "./grading.js";
import type { HistoryLeg } from "./types.js";
import type { ResultsSlice, StatRow } from "./results-types.js";
import type { SettledLegRow } from "./settle-core.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import { BET_LABELS as BET_LABEL_MAP } from "./official-bet-settle.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import type { ValueLegRow } from "./value-leg-track.js";
import type { GamesSgmBetRow } from "./games-sgm-freeze.js";
import { edgeBand } from "./value-leg-track.js";
import { normalizeResultsMarketKey } from "./extra-single-value-legs.js";
import type { ClosingLineResults } from "./clv-aggregate.js";
import { resultsAngleLabel } from "./results-angle-label.js";
import { resultsPriceBandLabel } from "./results-price-band.js";
import { RECORD_START_SLATE } from "./record-start-slate.js";
import type { MainPlayRecordMeta } from "./main-play-exact-line-profit.js";
import {
  aggregatePicksTabStats,
  type PicksTabLegRow,
} from "./picks-tab-freeze.js";
import type { ClvStoreFile } from "./clv-store.js";

function emptyStat(): StatRow {
  return { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null };
}

function addBetToStat(row: StatRow & { bets?: number }, bet: OfficialBetRow): void {
  if (bet.result === "pending") return;
  row.bets = (row.bets ?? 0) + 1;
  if (bet.result === "won") row.won += 1;
  else if (bet.result === "lost") row.lost += 1;
  else row.void += 1;
  if (bet.profitUnits != null) {
    row.staked += bet.stakeUnits;
    row.profit += bet.profitUnits;
  }
}

function roundUnits(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function finishRoi(row: StatRow): void {
  row.staked = roundUnits(row.staked);
  row.profit = roundUnits(row.profit);
  row.roi = row.staked > 0 ? row.profit / row.staked : null;
}

function withinDays(isoDate: string, ref: string, days: number): boolean {
  const a = new Date(isoDate + "T12:00:00Z").getTime();
  const b = new Date(ref + "T12:00:00Z").getTime();
  return Math.abs(a - b) <= days * 86400000;
}

function aggregateValueStats(legs: ValueLegRow[]): ResultsSlice["valueLegs"] {
  const record = {
    ...emptyStat(),
    legs: 0,
    hitRate: null as number | null,
    avgPrice: null as number | null,
    beatMarket: null as number | null,
  };
  const byMarket: ResultsSlice["valueLegs"]["byMarket"] = {};
  const byEdgeBand: ResultsSlice["valueLegs"]["byEdgeBand"] = {};
  const byAngle: ResultsSlice["valueLegs"]["byAngle"] = {};
  const byPriceBand: ResultsSlice["valueLegs"]["byPriceBand"] = {};

  let impliedSum = 0;
  let wins = 0;
  let priceSum = 0;

  for (const leg of legs) {
    if (leg.result === "pending") continue;
    const stake = leg.stakeUnits != null && leg.stakeUnits > 0 ? leg.stakeUnits : 1;
    record.legs += 1;
    if (leg.result === "won") {
      record.won += 1;
      wins += 1;
      record.staked += stake;
      record.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      record.lost += 1;
      record.staked += stake;
      record.profit -= stake;
    }
    priceSum += leg.price;
    impliedSum += 1 / leg.price;

    const mKey = normalizeResultsMarketKey(leg.market);
    const mRow = byMarket[mKey] ?? { ...emptyStat(), legs: 0 };
    mRow.legs += 1;
    if (leg.result === "won") {
      mRow.won += 1;
      mRow.staked += stake;
      mRow.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      mRow.lost += 1;
      mRow.staked += stake;
      mRow.profit -= stake;
    }
    finishRoi(mRow);
    byMarket[mKey] = mRow;

    const band = edgeBand(leg.edgeVsFair);
    const bRow = byEdgeBand[band] ?? { ...emptyStat(), legs: 0 };
    bRow.legs += 1;
    if (leg.result === "won") {
      bRow.won += 1;
      bRow.staked += stake;
      bRow.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      bRow.lost += 1;
      bRow.staked += stake;
      bRow.profit -= stake;
    }
    finishRoi(bRow);
    byEdgeBand[band] = bRow;

    const angle = leg.angle ?? resultsAngleLabel([]);
    const aRow = byAngle[angle] ?? { ...emptyStat(), legs: 0 };
    aRow.legs += 1;
    if (leg.result === "won") {
      aRow.won += 1;
      aRow.staked += stake;
      aRow.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      aRow.lost += 1;
      aRow.staked += stake;
      aRow.profit -= stake;
    }
    finishRoi(aRow);
    byAngle[angle] = aRow;

    const pb = resultsPriceBandLabel(leg.price);
    const pRow = byPriceBand[pb] ?? { ...emptyStat(), legs: 0 };
    pRow.legs += 1;
    if (leg.result === "won") {
      pRow.won += 1;
      pRow.staked += stake;
      pRow.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      pRow.lost += 1;
      pRow.staked += stake;
      pRow.profit -= stake;
    }
    finishRoi(pRow);
    byPriceBand[pb] = pRow;
  }

  finishRoi(record);
  const decided = record.won + record.lost;
  record.hitRate = decided > 0 ? record.won / decided : null;
  record.avgPrice = legs.length ? priceSum / legs.length : null;
  const avgImplied = legs.length ? impliedSum / legs.length : null;
  record.beatMarket =
    avgImplied != null && record.hitRate != null ? record.hitRate - avgImplied : null;

  return { record, byMarket, byEdgeBand, byAngle, byPriceBand, legs };
}

function modelBlock(graded: GradedProjectionLeg[]): ResultsSlice["model"] {
  const resolved = graded.filter((l) => l.result !== "void" && l.result !== "pending");
  const historyLegs: HistoryLeg[] = resolved.map((l) => ({
    id: l.id,
    date: l.slateDate,
    probability: l.probability,
    result: l.result === "won" ? "hit" : "miss",
  }));

  let brierLive: number | null = null;
  let brierShadow: number | null = null;
  if (resolved.length) {
    let sumLive = 0;
    let sumShadow = 0;
    let shadowN = 0;
    for (const l of resolved) {
      const y = l.result === "won" ? 1 : 0;
      sumLive += (l.probability - y) ** 2;
      if (l.probabilityMatchupShadow != null) {
        sumShadow += (l.probabilityMatchupShadow - y) ** 2;
        shadowN += 1;
      }
    }
    brierLive = sumLive / resolved.length;
    brierShadow = shadowN ? sumShadow / shadowN : null;
  }

  const tagHitRates: Record<string, { hits: number; total: number }> = {};
  for (const leg of resolved) {
    for (const tag of leg.tags) {
      const row = tagHitRates[tag] ?? { hits: 0, total: 0 };
      row.total += 1;
      if (leg.result === "won") row.hits += 1;
      tagHitRates[tag] = row;
    }
  }

  const h2hCalibration = aggregateH2hCalibrationBuckets(
    resolved.map((l) => ({
      probability: l.probability,
      result: l.result,
      h2hSnapshot: l.h2hSnapshot,
    }))
  );

  return {
    calibration: computeCalibration(historyLegs),
    brierLive,
    brierShadow,
    tagHitRates,
    h2hCalibration,
  };
}

export function buildResultsSlice(input: {
  officialLegs: SettledLegRow[];
  officialBets: OfficialBetRow[];
  valueLegRows: ValueLegRow[];
  gradedLegs: GradedProjectionLeg[];
  gamesSgmBets?: GamesSgmBetRow[];
  picksTabLegRows?: PicksTabLegRow[];
  clvStore?: ClvStoreFile;
  closingLine?: ClosingLineResults;
  impliedTeamTotalCorrelation?: ResultsSlice["impliedTeamTotalCorrelation"];
  mainPlayRecord?: MainPlayRecordMeta;
  now?: Date;
  graderVersion?: string;
  notBuiltBySlate?: ResultsSlice["notBuiltBySlate"];
}): ResultsSlice {
  const now = input.now ?? new Date();
  const ref = now.toISOString().slice(0, 10);

  const record = { ...emptyStat(), bets: 0 };
  const byBetType: ResultsSlice["official"]["byBetType"] = {};

  for (const bet of input.officialBets) {
    addBetToStat(record, bet);
    const key = BET_LABEL_MAP[bet.betType] ?? bet.label;
    const row = byBetType[key] ?? { ...emptyStat(), bets: 0 };
    addBetToStat(row, bet);
    byBetType[key] = row;
  }
  finishRoi(record);
  for (const row of Object.values(byBetType)) finishRoi(row);

  const betsByDate = new Map<string, OfficialBetRow[]>();
  for (const bet of input.officialBets) {
    const list = betsByDate.get(bet.slateDate) ?? [];
    list.push(bet);
    betsByDate.set(bet.slateDate, list);
  }
  const last14d = [...betsByDate.entries()]
    .filter(([d]) => withinDays(d, ref, 14))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, bets]) => ({ date, bets }));

  const mainPlayBets = input.officialBets.filter(
    (b) => b.betType === "mainPlay" && b.result !== "pending" && b.profitUnits != null
  );
  const mainPlayRecord =
    input.mainPlayRecord ??
    (mainPlayBets.length
      ? {
          earlierSystemBets: mainPlayBets.filter((b) => b.recordSystem === "earlier-system").length,
          recordedProfit: mainPlayBets.reduce((s, b) => s + (b.profitUnits ?? 0), 0),
          exactLineProfit: mainPlayBets.reduce((s, b) => s + (b.profitUnits ?? 0), 0),
        }
      : undefined);

  return {
    updatedAt: now.toISOString(),
    ...(input.graderVersion ? { graderVersion: input.graderVersion } : {}),
    ...(input.notBuiltBySlate?.length ? { notBuiltBySlate: input.notBuiltBySlate } : {}),
    official: {
      record,
      byBetType,
      last14d,
      bets: input.officialBets,
      legs: input.officialLegs,
    },
    valueLegs: aggregateValueStats(input.valueLegRows),
    model: modelBlock(input.gradedLegs),
    gradedLegs: input.gradedLegs,
    ...(input.gamesSgmBets?.length ? { gamesSgm: { bets: input.gamesSgmBets } } : {}),
    ...(input.picksTabLegRows?.length
      ? { picksTab: aggregatePicksTabStats(input.picksTabLegRows, input.clvStore) }
      : {}),
    recordStartSlate: RECORD_START_SLATE,
    ...(mainPlayRecord
      ? {
          mainPlayRecord: {
            earlierSystemBets: mainPlayRecord.earlierSystemBets,
            recordedProfit: roundUnits(mainPlayRecord.recordedProfit),
            exactLineProfit: roundUnits(mainPlayRecord.exactLineProfit),
          },
        }
      : {}),
    ...(input.closingLine ? { closingLine: input.closingLine } : {}),
    ...(input.impliedTeamTotalCorrelation
      ? { impliedTeamTotalCorrelation: input.impliedTeamTotalCorrelation }
      : {}),
  };
}