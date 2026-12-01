import fs from "fs";
import path from "path";
import type { HistoryLeg, InjuryEntry, PickLeg } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import {
  applyBacktestExperimentalArm,
  applyBacktestLiveArm,
  applyBacktestPlaybookArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { historyLegsFromData, runOfflineSlate } from "./model-calibration-offline.js";
import { loadGameLogCache, gameLogCachePath, type GameLogCacheFile } from "./game-log-cache.js";
import { fromDataBranch } from "./model-calibration-offline.js";
import { buildMinutesValidateReport } from "./minutes-validate-report.js";
import { loadOddsForOfflineSlate } from "./model-calibration-offline.js";
import { buildPitLogsMap, assertPointInTimeInputs } from "./point-in-time-audit.js";
import { historyOddsExists, readHistoryInjuries } from "./history-odds-map.js";
import { tryFromDataBranch } from "./backtest-data-read.js";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { writeRuntimeConfig } from "./runtime-config.js";
import type {
  BacktestArmMetrics,
  BacktestHistoryFile,
  BacktestLatestPointer,
  BacktestStatusFile,
} from "./backtest-file.js";
import { BACKTEST_LATEST_POINTER, BACKTEST_STATUS_FILE } from "./backtest-file.js";
import {
  decideExperimentalCard,
  armsSelectionFingerprintsDiffer,
  ODDS_COVERAGE_MIN,
  valueLegRoiSuspect,
} from "./backtest-failclosed.js";
import {
  accumulateSlateBucketMetrics,
  accumulateValueLegRow,
  countOfficialCardBets,
  emptyBacktestBucketViews,
  emptyValueLegAccumulator,
  accumulatePlaybookTaggedLegRow,
  finalizeBacktestBucketViews,
  finalizeValueLegAccumulator,
  historicalOddsGameCoverage,
  officialCardSelectionFingerprint,
  pickHasHistoricalOrPublishedPrice,
  settledAngleRows,
} from "./backtest-scoring.js";
import { officialCardSettlementForSlate } from "./backtest-official-settlement.js";
import { settledRowsForSlatePicks } from "./angle-history-mapper.js";
import { exactLinePreTipPrice } from "./playbook/exact-line-price.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { applyRuntimeExperimentalCorrection } from "./correct-runtime-experimental.js";
import {
  coverageRowFromSnapshot,
  pitInjurySnapshotForSlate,
  taggedLegCountsByPlay,
  type PlaybookInjuryCoverageRow,
} from "./backtest-pit-injuries.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import { applyPlaybookTagsOffline, playbookPickPoolForSlate } from "./playbook-offline-pool.js";

function loadGameLogCacheOrBranch(dataRoot: string): GameLogCacheFile {
  const p = gameLogCachePath(dataRoot);
  if (!fs.existsSync(p)) {
    return JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  }
  return loadGameLogCache(dataRoot);
}

const clearArmOverrides = clearBacktestArmOverrides;
const applyLiveArm = applyBacktestLiveArm;
const applyExperimentalArm = applyBacktestExperimentalArm;

export function runArmForRange(
  label: "LIVE" | "EXPERIMENTAL" | "PLAYBOOK",
  dates: string[],
  dataRoot: string,
  historyLegs: HistoryLeg[]
): BacktestArmMetrics {
  if (label === "LIVE") applyLiveArm();
  else if (label === "PLAYBOOK") applyBacktestPlaybookArm();
  else applyExperimentalArm();

  try {
    const cache = loadGameLogCacheOrBranch(dataRoot);
    const valueAcc = emptyValueLegAccumulator();
    let maeOverallSum = 0;
    let maeOverallN = 0;
    let maeBenSum = 0;
    let maeBenN = 0;
    let officialUnits = 0;
    let officialBets = 0;
    let officialBuilt = 0;
    let officialSettled = 0;
    let officialUnsettled = 0;
    let maxOfficialOnSlate = 0;
    const selectionByDate: Record<string, string> = {};
    const officialSettlementBySlate: import("./backtest-official-settlement.js").OfficialSettlementSlateRow[] =
      [];
    const buckets = emptyBacktestBucketViews();
    const playbookCoverage: PlaybookInjuryCoverageRow[] = [];

    for (const date of dates) {
      try {
        let pitInjuries: InjuryEntry[] | undefined;
        if (label === "PLAYBOOK") {
          const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
          playbookCoverage.push(coverageRowFromSnapshot(date, pit));
          if (!pit.ok) {
            console.warn(`backtest PLAYBOOK skip slate ${date}: ${pit.reason}`);
            continue;
          }
          pitInjuries = pit.injuries;
        }

        const { picks: modelPicks, multis, slate: modelSlate } = runOfflineSlate(date, cache, {
          dataRoot,
          injuries: pitInjuries,
        });
        let picks = modelPicks;
        let slate = modelSlate;

        const injuries =
          pitInjuries ??
          ((readHistoryInjuries<InjuryEntry[]>(dataRoot, date) as InjuryEntry[] | null) ??
            (JSON.parse(
              fs.existsSync(path.join(dataRoot, date, "injuries.json"))
                ? fs.readFileSync(path.join(dataRoot, date, "injuries.json"), "utf8")
                : "[]"
            ) as InjuryEntry[]));
        const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
        for (const [id, row] of Object.entries(cache)) {
          if (row?.logs?.length) logsFromCache.set(id, row.logs);
        }
        const slateGameIds = new Set(slate.map((g) => g.id));
        const pitLogs = buildPitLogsMap(logsFromCache, date, slateGameIds);

        if (label === "PLAYBOOK" && pitInjuries) {
          const pool = playbookPickPoolForSlate({
            slateDate: date,
            cache,
            dataRoot,
            rootDir: BACKTEST_REPO_ROOT,
            injuries: pitInjuries,
          });
          slate = pool.slate;
          picks = applyPlaybookTagsOffline({
            picks: pool.picks,
            injuries: pitInjuries,
            logsByPlayer: pitLogs,
            slate: pool.slate,
            rootDir: BACKTEST_REPO_ROOT,
          });
          const row = playbookCoverage[playbookCoverage.length - 1];
          if (row && !row.skipped) row.taggedByPlay = taggedLegCountsByPlay(picks);
        }

        const pitCheck = assertPointInTimeInputs({
          slateDate: date,
          slate,
          logsByPlayer: pitLogs,
          injuries,
          picks,
        });
        if (!pitCheck.ok) {
          console.warn(
            `backtest PIT audit slate ${date}: ${pitCheck.violations.slice(0, 3).join("; ")}`
          );
        }

        selectionByDate[date] = officialCardSelectionFingerprint(multis);
        const slateBets = countOfficialCardBets(multis);
        maxOfficialOnSlate = Math.max(maxOfficialOnSlate, slateBets);

        const { allOddsMap } = loadOddsForOfflineSlate(date, dataRoot, picks);
        const histQuotes =
          readHistoryOddsMap(dataRoot, date) ??
          (allOddsMap.size
            ? (allOddsMap as unknown as Map<string, Record<string, HistoryOddsQuote>>)
            : null);
        const rows = settledRowsForSlatePicks({
          date,
          historyLegs,
          picks,
          injuries,
          logsByPlayer: logsFromCache,
          playerMeta: new Map(),
        });
        const settlement = officialCardSettlementForSlate({
          date,
          multis,
          picks,
          historyLegs,
          settledRows: rows,
        });
        officialUnits += settlement.units;
        officialBets += settlement.settledBetCount;
        officialBuilt += settlement.built;
        officialSettled += settlement.settled;
        officialUnsettled += settlement.unsettled;
        officialSettlementBySlate.push({
          slateDate: date,
          built: settlement.built,
          settled: settlement.settled,
          unsettled: settlement.unsettled,
          units: settlement.units,
          unsettledReasons: settlement.bets
            .filter((b) => b.status === "unsettled")
            .map((b) => `${b.betType}: ${b.reason ?? "pending"}`),
        });
        const pickById = new Map(picks.map((p) => [p.id, p]));
        for (const row of rows) {
          const pick = pickById.get(row.id);
          if (label === "PLAYBOOK" && pick && !pick.tags.some((t) => t.startsWith("playbook:"))) {
            continue;
          }
          const priced = pick
            ? pickHasHistoricalOrPublishedPrice(pick, allOddsMap.size ? allOddsMap : null)
            : false;
          if (label === "PLAYBOOK") {
            accumulatePlaybookTaggedLegRow(
              valueAcc,
              row,
              pick,
              pick ? exactLinePreTipPrice(pick, histQuotes) : null
            );
          } else {
            accumulateValueLegRow(valueAcc, row, pick, priced);
          }
        }

        const metricPicks =
          label === "PLAYBOOK"
            ? picks.filter((p) => p.tags.some((t) => t.startsWith("playbook:")))
            : picks;
        const metricRows =
          label === "PLAYBOOK"
            ? rows.filter((r) => metricPicks.some((p) => p.id === r.id))
            : rows;
        accumulateSlateBucketMetrics({
          views: buckets,
          multis,
          picks: metricPicks.length ? metricPicks : picks,
          rows: metricRows,
          allOddsMap: allOddsMap.size ? allOddsMap : null,
          injuries,
          logsByPlayer: pitLogs,
        });

        try {
          const maeReport = buildMinutesValidateReport({
            slateDate: date,
            picks,
            slate,
            injuries,
            cache,
          });
          if (maeReport.withActual) {
            maeOverallSum += maeReport.maeOverall * maeReport.withActual;
            maeOverallN += maeReport.withActual;
          }
          if (maeReport.maeBeneficiaries > 0) {
            maeBenSum += maeReport.maeBeneficiaries;
            maeBenN += 1;
          }
        } catch (maeErr) {
          console.warn(
            `backtest ${label} slate ${date} MAE:`,
            maeErr instanceof Error ? maeErr.message : maeErr
          );
        }
      } catch (e) {
        console.warn(`backtest ${label} slate ${date}:`, e instanceof Error ? e.message : e);
      }
    }

    finalizeBacktestBucketViews(buckets);
    const valueStats = finalizeValueLegAccumulator(valueAcc);

    return {
      label,
      valueLegRoi: valueStats.roi,
      valueLegHitRate: valueStats.hitRate,
      valueLegSample: valueStats.legs,
      unpricedExcluded: valueStats.unpricedExcluded,
      officialPnlUnits: officialUnits,
      officialBets,
      officialBetsBuilt: officialBuilt,
      officialBetsSettled: officialSettled,
      officialBetsUnsettled: officialUnsettled,
      officialSettlementBySlate:
        label === "LIVE" ? officialSettlementBySlate : undefined,
      maeOverall: maeOverallN ? maeOverallSum / maeOverallN : 0,
      maeBeneficiaries: maeBenN ? maeBenSum / maeBenN : 0,
      maxOfficialBetsOnSlate: maxOfficialOnSlate,
      selectionByDate,
      buckets,
      ...(label === "PLAYBOOK" ? { playbookInjuryCoverage: playbookCoverage } : {}),
    };
  } finally {
    clearArmOverrides();
  }
}

export { decideExperimentalCard };

export function runBacktestHistory(input: {
  from: string;
  to?: string;
  dataRoot: string;
  now?: Date;
  /** When set, only these slate YYYY-MM-DD keys are evaluated (inclusive list, not a range). */
  slateDates?: string[];
}): BacktestHistoryFile {
  const range = resolveBackfillRange({ from: input.from, to: input.to, now: input.now });
  if ("error" in range) throw new Error(range.error);
  const rangeDates = input.slateDates?.length ? input.slateDates : range.dates;
  const dates = rangeDates.filter((d) => {
    if (
      historyOddsExists(input.dataRoot, d) ||
      tryFromDataBranch(`public/data/history/${d}/odds.json`) != null
    ) {
      return true;
    }
    console.warn(`backtest: exclude slate ${d} — no usable historical odds`);
    return false;
  });
  let historyLegs: HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    const local = path.join(input.dataRoot, "history.json");
    if (fs.existsSync(local)) {
      const h = JSON.parse(fs.readFileSync(local, "utf8")) as { legs: HistoryLeg[] };
      historyLegs = h.legs;
    }
  }
  const live = runArmForRange("LIVE", dates, input.dataRoot, historyLegs);
  const experimental = runArmForRange("EXPERIMENTAL", dates, input.dataRoot, historyLegs);
  const playbook = runArmForRange("PLAYBOOK", dates, input.dataRoot, historyLegs);
  const coverage = historicalOddsGameCoverage(rangeDates, input.dataRoot);
  const armsDiffer = armsSelectionFingerprintsDiffer(
    live.selectionByDate,
    experimental.selectionByDate
  );
  if (dates.length > 0 && !armsDiffer) {
    console.warn(
      "backtest: LIVE and EXPERIMENTAL official-card selections identical on all scored slates (arms must differ to enable experimental)"
    );
  }
  const decisionCore = decideExperimentalCard({
    live,
    experimental,
    oddsCoveragePct: coverage.pct,
    armsDiffer,
    maxOfficialBetsPerSlate: Math.max(
      live.maxOfficialBetsOnSlate,
      experimental.maxOfficialBetsOnSlate
    ),
    suspectLiveValueRoi: valueLegRoiSuspect(live.valueLegRoi),
    suspectExpValueRoi: valueLegRoiSuspect(experimental.valueLegRoi),
  });
  const file: BacktestHistoryFile = {
    from: range.from,
    to: range.to,
    writtenAt: new Date().toISOString(),
    slates: rangeDates,
    live,
    experimental,
    playbook,
    playbookInjuryCoverage: playbook.playbookInjuryCoverage,
    decision: {
      ...decisionCore,
      oddsCoveragePct: coverage.pct,
      armsDiffer,
      gamesCovered: coverage.gamesCovered,
      gamesTotal: coverage.gamesTotal,
      playbookCardAdmin: false,
    },
    combined: {},
    note: "Value ROI uses priced legs at EV≥8%; official metrics from rebuilt card multis.",
  };
  return file;
}

export function persistBacktestResults(dataRoot: string, report: BacktestHistoryFile): {
  reportPath: string;
  pointerPath: string;
  runtimePath: string;
  insufficientHistoricalOdds?: boolean;
} {
  const histCoverage = historicalOddsGameCoverage(report.slates, dataRoot);
  const evidenceDir = path.join(dataRoot, "evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  if (histCoverage.pct < ODDS_COVERAGE_MIN) {
    const status: BacktestStatusFile = {
      writtenAt: new Date().toISOString(),
      from: report.from,
      to: report.to,
      gamesCovered: histCoverage.gamesCovered,
      gamesTotal: histCoverage.gamesTotal,
      oddsCoveragePct: histCoverage.pct,
      status: `insufficient historical odds: ${histCoverage.gamesCovered} of ${histCoverage.gamesTotal} games`,
    };
    const statusPath = path.join(dataRoot, BACKTEST_STATUS_FILE);
    atomicWriteJsonSync(statusPath, status);
    console.warn(`backtest: skipped result write — ${status.status}`);
    return {
      reportPath: "",
      pointerPath: "",
      runtimePath: "",
      insufficientHistoricalOdds: true,
    };
  }

  const corrected = applyRuntimeExperimentalCorrection(dataRoot, report);
  const name = `backtest-${report.from}-${report.to}.json`;
  const reportPath = path.join(evidenceDir, name);
  atomicWriteJsonSync(reportPath, report);
  const pointer: BacktestLatestPointer = {
    file: name,
    writtenAt: report.writtenAt,
    from: report.from,
    to: report.to,
  };
  const pointerPath = path.join(dataRoot, BACKTEST_LATEST_POINTER);
  atomicWriteJsonSync(pointerPath, pointer);
  const runtimePath = writeRuntimeConfig(dataRoot, {
    experimentalCard: corrected.experimentalCard,
    playbookCardAdmin: report.decision.playbookCardAdmin ?? false,
    reason: [
      corrected.reason,
      report.playbookDecision?.reason ? `playbook: ${report.playbookDecision.reason}` : "",
    ]
      .filter(Boolean)
      .join(" · ") || undefined,
    updatedAt: report.writtenAt,
    backtestFrom: report.from,
    backtestTo: report.to,
  });
  return { reportPath, pointerPath, runtimePath };
}