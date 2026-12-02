import {
  accumulatePlaybookSlateMetrics,
  mergeAccMaps,
  type PlaybookMetricAcc,
} from "./playbook/backtest-report-metrics.js";
import { backtest17SlateDates } from "./backtest-slate-range.js";
import { fromDataBranch, historyLegsFromData } from "./model-calibration-offline.js";
import { gameLogCachePath, loadGameLogCache, type GameLogCacheFile } from "./game-log-cache.js";
import fs from "fs";
import { settledRowsForSlatePicks } from "./angle-history-mapper.js";
import { pitInjurySnapshotForSlate } from "./backtest-pit-injuries.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import {
  applyPlaybookTagsOffline,
  playbookPickPoolForSlate,
} from "./playbook-offline-pool.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import {
  applyBacktestPlaybookArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { setAbsenceAngleEngineOverride } from "./absence-angle-config.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import type { PriceBucketRow } from "./backtest-placebo.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";
import { scoreFirstRungLegs, type Step11ScoredLeg } from "./absence-angle-step11-scored-legs.js";

export type { Step11ScoredLeg } from "./absence-angle-step11-scored-legs.js";

export type AbsenceAngleBacktestRow = {
  label: string;
  plays: PlaybookPlayId[];
  legs: number;
  hits: number;
  hitRate: number;
  impliedFromPrice: number;
  roi: number;
  tagged: number;
  slates: number;
};

function mergePlays(
  acc: Map<PlaybookPlayId, PlaybookMetricAcc>,
  plays: PlaybookPlayId[]
): PlaybookMetricAcc {
  const out: PlaybookMetricAcc = {
    tagged: 0,
    priced: 0,
    unpriced: 0,
    legs: 0,
    hits: 0,
    roi: 0,
    pSum: 0,
    impliedSum: 0,
    mix: {},
  };
  for (const play of plays) {
    const c = acc.get(play);
    if (!c) continue;
    out.tagged += c.tagged;
    out.priced += c.priced;
    out.unpriced += c.unpriced;
    out.legs += c.legs;
    out.hits += c.hits;
    out.roi += c.roi;
    out.pSum += c.pSum;
    out.impliedSum += c.impliedSum;
    for (const [k, v] of Object.entries(c.mix)) {
      out.mix[k] = (out.mix[k] ?? 0) + v;
    }
  }
  return out;
}

function finalizeRow(
  label: string,
  plays: PlaybookPlayId[],
  c: PlaybookMetricAcc,
  slates: number
): AbsenceAngleBacktestRow {
  return {
    label,
    plays,
    legs: c.legs,
    hits: c.hits,
    hitRate: c.legs ? c.hits / c.legs : 0,
    impliedFromPrice: c.legs ? c.impliedSum / c.legs : 0,
    roi: c.legs ? c.roi / c.legs : 0,
    tagged: c.tagged,
    slates,
  };
}

function loadGameLogCacheOrBranch(dataRoot: string): GameLogCacheFile {
  const p = gameLogCachePath(dataRoot);
  if (!fs.existsSync(p)) {
    return JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  }
  return loadGameLogCache(dataRoot);
}

export function runAbsenceAngleStep11SlateLoop(input: {
  dataRoot: string;
  baselineBuckets: PriceBucketRow[];
  onSlate?: (chunk: { date: string; engine: Step11ScoredLeg[]; legacy: Step11ScoredLeg[] }) => void;
}): { slateDates: string[]; engineLegs: Step11ScoredLeg[]; legacyLegs: Step11ScoredLeg[] } {
  const slateDates = backtest17SlateDates(input.dataRoot);
  const cache = loadGameLogCacheOrBranch(input.dataRoot);
  const historyLegs = historyLegsFromData();
  const logsByPlayer = new Map(
    Object.entries(cache)
      .filter(([, v]) => v?.logs?.length)
      .map(([k, v]) => [k, v!.logs])
  );

  const engineLegs: Step11ScoredLeg[] = [];
  const legacyLegs: Step11ScoredLeg[] = [];

  for (const engine of [true, false] as const) {
    const allRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
    applyBacktestPlaybookArm();
    setAbsenceAngleEngineOverride(engine);
    try {
      for (const date of slateDates) {
        const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
        if (!pit.ok) continue;
        const pool = playbookPickPoolForSlate({
          slateDate: date,
          cache,
          dataRoot: input.dataRoot,
          rootDir: BACKTEST_REPO_ROOT,
          injuries: pit.injuries,
        });
        const slateGameIds = new Set(pool.slate.map((g) => g.id));
        const pitLogs = buildPitLogsMap(logsByPlayer, date, slateGameIds);
        const picks = applyPlaybookTagsOffline({
          picks: pool.picks,
          injuries: pit.injuries,
          logsByPlayer: pitLogs,
          slate: pool.slate,
          rootDir: BACKTEST_REPO_ROOT,
          slateDate: date,
        });
        const rowsSettled = settledRowsForSlatePicks({
          date,
          historyLegs,
          picks,
          injuries: pit.injuries,
          logsByPlayer: pitLogs,
        });
        const historyOdds = readHistoryOddsMap(input.dataRoot, date);
        const slateMetrics = accumulatePlaybookSlateMetrics({
          picks,
          rows: rowsSettled,
          baselineBuckets: input.baselineBuckets,
          historyOdds,
        });
        mergeAccMaps(allRule, slateMetrics.byRule);

        const scored = scoreFirstRungLegs({
          picks,
          rows: rowsSettled,
          historyOdds,
          injuries: pit.injuries,
          pitLogs,
          slateDate: date,
          arm: engine ? "engine" : "legacy",
        });
        if (engine) {
          engineLegs.push(...scored);
          input.onSlate?.({ date, engine: scored, legacy: [] });
        } else {
          legacyLegs.push(...scored);
          input.onSlate?.({ date, engine: [], legacy: scored });
        }
      }
    } finally {
      setAbsenceAngleEngineOverride(null);
      clearBacktestArmOverrides();
    }
    void allRule;
  }

  return { slateDates, engineLegs, legacyLegs };
}

export function runAbsenceAngleStep11Backtest(input: {
  dataRoot: string;
  baselineBuckets: PriceBucketRow[];
}): { rows: AbsenceAngleBacktestRow[]; slateDates: string[] } {
  const enginePlays: PlaybookPlayId[] = ["R1", "R2", "R3", "R4"];
  const legacyPlays: PlaybookPlayId[] = ["R2", "R3", "R4"];
  const allEngineRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  const allLegacyRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  let slatesRun = 0;

  const slateDates = backtest17SlateDates(input.dataRoot);
  const cache = loadGameLogCacheOrBranch(input.dataRoot);
  const historyLegs = historyLegsFromData();
  const logsByPlayer = new Map(
    Object.entries(cache)
      .filter(([, v]) => v?.logs?.length)
      .map(([k, v]) => [k, v!.logs])
  );

  for (const engine of [true, false] as const) {
    applyBacktestPlaybookArm();
    setAbsenceAngleEngineOverride(engine);
    try {
      for (const date of slateDates) {
        const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
        if (!pit.ok) continue;
        const pool = playbookPickPoolForSlate({
          slateDate: date,
          cache,
          dataRoot: input.dataRoot,
          rootDir: BACKTEST_REPO_ROOT,
          injuries: pit.injuries,
        });
        const slateGameIds = new Set(pool.slate.map((g) => g.id));
        const pitLogs = buildPitLogsMap(logsByPlayer, date, slateGameIds);
        const picks = applyPlaybookTagsOffline({
          picks: pool.picks,
          injuries: pit.injuries,
          logsByPlayer: pitLogs,
          slate: pool.slate,
          rootDir: BACKTEST_REPO_ROOT,
          slateDate: date,
        });
        const rowsSettled = settledRowsForSlatePicks({
          date,
          historyLegs,
          picks,
          injuries: pit.injuries,
          logsByPlayer: pitLogs,
        });
        const historyOdds = readHistoryOddsMap(input.dataRoot, date);
        const slateMetrics = accumulatePlaybookSlateMetrics({
          picks,
          rows: rowsSettled,
          baselineBuckets: input.baselineBuckets,
          historyOdds,
        });
        if (engine) {
          mergeAccMaps(allEngineRule, slateMetrics.byRule);
          slatesRun += 1;
        } else {
          mergeAccMaps(allLegacyRule, slateMetrics.byRule);
        }
      }
    } finally {
      setAbsenceAngleEngineOverride(null);
      clearBacktestArmOverrides();
    }
  }

  const rows: AbsenceAngleBacktestRow[] = [
    finalizeRow(
      "Engine-tagged (R1–R4)",
      enginePlays,
      mergePlays(allEngineRule, enginePlays),
      slatesRun
    ),
    finalizeRow(
      "Legacy (R2–R4)",
      legacyPlays,
      mergePlays(allLegacyRule, legacyPlays),
      slatesRun
    ),
  ];

  return { rows, slateDates };
}