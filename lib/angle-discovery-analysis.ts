import fs from "fs";
import { backtest17SlateDates } from "./backtest-slate-range.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import { injuriesForAngleDiscovery } from "./angle-discovery-injuries.js";
import { rosterIdsByTeamOnSlate } from "./playbook-offline-pool.js";
import {
  bootstrapStemPicksFromHistoryOdds,
  picksFromHistoryOddsMap,
} from "./offline-slate-bootstrap.js";
import { readHistorySlate } from "./history-slate.js";
import type { InjuryEntry } from "./types.js";
import { buildPitLogsMap, assertPointInTimeInputs } from "./point-in-time-audit.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import {
  historyLegHit,
  matchHistoryToPick,
} from "./angle-history-mapper.js";
import { gradeLegFromBox } from "./grading.js";
import { historyLegsFromData } from "./model-calibration-offline.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import { gameLogCachePath, loadGameLogCache } from "./game-log-cache.js";
import { fromDataBranch } from "./model-calibration-offline.js";
import {
  applyBacktestPlaybookArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { setAbsenceAngleEngineOverride } from "./absence-angle-config.js";
import { discoveryHoldoutSplit } from "./angle-discovery-split.js";
import { discoveryBestAuPrice } from "./angle-discovery-price.js";
import {
  angleFamiliesForDiscoveryLegMerged,
  priceTagFamilies,
  auBookSpreadFromHistory,
  isSubSliceOf,
  legPoolKey,
  situationPlaysByPlayer,
} from "./angle-discovery-families.js";
import { detectPlaybookSituations } from "./playbook/detect.js";
import {
  summarizeFamilies,
  multiCardRoiForFamily,
  familyRowCountMap,
  summarizePriceBandView,
  perSlateRoiForFamily,
  type LegRow,
  type FamilySplitStats,
  type MultiCardStats,
  type PriceBandSlice,
  type PerSlateRoiRow,
} from "./angle-discovery-stats.js";
import {
  ANGLE_DISCOVERY_MISSING_CAUSES,
  assertRequestedBaseFamiliesPresent,
} from "./angle-discovery-requested.js";
import { absenceMetaForLeg } from "./angle-discovery-injuries.js";
import { focusFamilySections, formatFocusMarkdown } from "./angle-discovery-focus.js";

export type AngleDiscoveryReport = {
  generatedAt: string;
  slateCount: number;
  discoverySlates: string[];
  holdoutSlates: string[];
  pitCitations: string[];
  missingFamilyCauses: typeof ANGLE_DISCOVERY_MISSING_CAUSES;
  totalFamilies: number;
  totalLegRows: number;
  families: FamilySplitStats[];
  candidates: FamilySplitStats[];
  multiCards: MultiCardStats[];
  pitViolations: { date: string; n: number }[];
  baseFamilyCounts: { family: string; discovery: number; holdout: number }[];
  priceBandView: PriceBandSlice[];
  nearMissPerSlate: PerSlateRoiRow[];
  nearMissFamily: string;
  focusMarkdown: string;
};


function settleLegResult(
  date: string,
  leg: import("./types.js").PickLeg,
  historyLegs: import("./types.js").HistoryLeg[],
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>
): "hit" | "miss" | null {
  const fromHist = historyLegs.filter((h) => h.date === date);
  const h = fromHist.find((row) => matchHistoryToPick(row, [leg]));
  if (h) {
    const r = historyLegHit(h);
    if (r !== "other") return r;
  }
  const onDate = logsByPlayer
    .get(leg.playerId)
    ?.find((g) => g.date === date || g.date?.startsWith(date));
  if (!onDate) return null;
  const grade = gradeLegFromBox(leg, {
    minutes: onDate.minutes,
    pts: onDate.pts,
    reb: onDate.reb,
    ast: onDate.ast,
    threes: onDate.threes ?? 0,
  });
  if (grade === "void") return null;
  return grade === "hit" ? "hit" : "miss";
}

function loadCache(dataRoot: string): GameLogCacheFile {
  const p = gameLogCachePath(dataRoot);
  if (fs.existsSync(p)) return loadGameLogCache(dataRoot);
  return JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
}

function firstRungIds(picks: import("./types.js").PickLeg[]): Set<string> {
  const minLine = new Map<string, number>();
  for (const p of picks) {
    const k = `${p.playerId}|${p.market}`;
    const prev = minLine.get(k);
    if (prev == null || p.line < prev) minLine.set(k, p.line);
  }
  const first = new Set<string>();
  for (const p of picks) {
    const k = `${p.playerId}|${p.market}`;
    if (minLine.get(k) === p.line) first.add(p.id);
  }
  return first;
}

const NEAR_MISS_FAMILY = "combo_abs_legacy_R4+stat_pts";

export type AngleDiscoveryOptions = {
  /** When false, skips the “all requested base families must have legs” guard (single-slate smoke). */
  requireBaseFamilies?: boolean;
};

export function runAngleDiscoveryAnalysis(
  dataRoot: string,
  slateDatesOverride?: string[],
  options?: AngleDiscoveryOptions
): AngleDiscoveryReport {
  const slateDates = (slateDatesOverride ?? backtest17SlateDates(dataRoot)).sort();
  const { discovery, holdout } = discoveryHoldoutSplit(slateDates);
  const discoverySet = new Set(discovery);
  const holdoutSet = new Set(holdout);
  const cache = loadCache(dataRoot);
  const historyLegs = historyLegsFromData();
  const historyLegsByDate = new Map<string, import("./types.js").HistoryLeg[]>();
  for (const h of historyLegs) {
    const arr = historyLegsByDate.get(h.date) ?? [];
    arr.push(h);
    historyLegsByDate.set(h.date, arr);
  }
  const logsByPlayer = new Map(
    Object.entries(cache)
      .filter(([, v]) => v?.logs?.length)
      .map(([k, v]) => [k, v!.logs])
  );

  const pitCitations = [
    "Logs: `lib/point-in-time-audit.ts` `filterLogsPointInTime` (L14–23), `buildPitLogsMap` (L67–76).",
    "Injuries: `lib/backtest-pit-injuries.ts` `pitInjurySnapshotForSlate` (official / history snapshot before tip).",
    "Odds: `lib/history-odds-map.ts` `readHistoryOddsMap` → `public/data/history/<date>/odds.json`; price `lib/angle-discovery-price.ts` AU book subset ≥$1.50.",
    "Audit: `assertPointInTimeInputs` (L28–65) per slate before scoring.",
    "Game logs on slate: `pitScopedGameLogCache` in offline model path (`lib/model-calibration-offline.ts` ~257–258).",
    "Playbook situations: `lib/playbook/detect.ts` `detectPlaybookSituations` + `situationPlaysByPlayer` in `lib/angle-discovery-families.ts` for `abs_engine_*` / `opp_absence` on offline pool.",
  ];

  const legRows: LegRow[] = [];
  const pitViolations: { date: string; n: number }[] = [];
  const familyKeys = new Map<string, Set<string>>();

  applyBacktestPlaybookArm();
  try {
    for (const date of slateDates) {
      const historyOdds = readHistoryOddsMap(dataRoot, date);
      if (!historyOdds?.size) continue;
      const slate = readHistorySlate(dataRoot, date);
      if (!slate?.length) continue;

      const poolInput = {
        slate,
        historyOdds,
        cache,
        rootDir: BACKTEST_REPO_ROOT,
        slateDate: date,
      };
      const picksStem = picksFromHistoryOddsMap(poolInput);
      if (!picksStem.length) continue;

      const slateGameIds = new Set(slate.map((g) => g.id));
      const pitLogs = buildPitLogsMap(logsByPlayer, date, slateGameIds);
      const stems = bootstrapStemPicksFromHistoryOdds(poolInput);
      const injuries = injuriesForAngleDiscovery({
        dataRoot,
        date,
        picks: stems,
        slate,
      });
      if (!injuries) continue;
      const rosterIdsByTeam = rosterIdsByTeamOnSlate(slate, BACKTEST_REPO_ROOT);
      const detectInput = {
        injuries,
        picks: stems,
        logsByPlayer: pitLogs,
        slate,
        rosterIdsByTeam,
        rootDir: BACKTEST_REPO_ROOT,
        slateDate: date,
      };

      setAbsenceAngleEngineOverride(true);
      const playsEngine = situationPlaysByPlayer(detectPlaybookSituations(detectInput));
      setAbsenceAngleEngineOverride(false);
      const playsLegacy = situationPlaysByPlayer(detectPlaybookSituations(detectInput));
      setAbsenceAngleEngineOverride(null);

      const picks = picksStem.map((p) => structuredClone(p));
      for (const leg of picks) auBookSpreadFromHistory(leg, historyOdds);

      const pitCheck = assertPointInTimeInputs({
        slateDate: date,
        slate,
        logsByPlayer: pitLogs,
        injuries,
        picks,
      });
      if (!pitCheck.ok) {
        pitViolations.push({ date, n: pitCheck.violations.length });
      }

      const firstIds = firstRungIds(picks);
      const familyCache = new Map<string, string[]>();
      const metaCache = new Map<string, ReturnType<typeof absenceMetaForLeg>>();
      const settleCache = new Map<string, "hit" | "miss" | null>();
      const dayHistory = historyLegsByDate.get(date) ?? [];

      for (const leg of picks) {
        const priced = discoveryBestAuPrice(leg, historyOdds);
        if (!priced) continue;
        let result = settleCache.get(leg.id);
        if (result === undefined) {
          result = settleLegResult(date, leg, dayHistory, logsByPlayer);
          settleCache.set(leg.id, result);
        }
        if (!result) continue;
        const implied = 1 / priced.price;
        const hit = result === "hit";
        const profit = hit ? priced.price - 1 : -1;
        const meta =
          metaCache.get(leg.playerId) ??
          absenceMetaForLeg({
            leg,
            injuries,
            picks,
            slate,
            logsByPlayer: pitLogs,
            slateDate: date,
          });
        metaCache.set(leg.playerId, meta);
        const coreKey = `${leg.playerId}|${leg.market}`;
        let coreFamilies = familyCache.get(coreKey);
        if (!coreFamilies) {
          const merged = angleFamiliesForDiscoveryLegMerged({
            leg,
            picks,
            ctx: { picks, injuries, logsByPlayer: pitLogs },
            impliedFromPrice: implied,
            settledPrice: priced.price,
            enginePlays: playsEngine.get(leg.playerId),
            legacyPlays: playsLegacy.get(leg.playerId),
            slate,
            slateDate: date,
            slateGameIds,
            logsByPlayer: pitLogs,
            injuries,
          });
          coreFamilies = merged.filter(
            (f) => !f.startsWith("price_") && f !== "line_gap_model"
          );
          familyCache.set(coreKey, coreFamilies);
        }
        const families = [
          ...new Set([
            ...coreFamilies,
            ...priceTagFamilies(leg, implied, priced.price),
          ]),
        ];
        for (const family of families) {
            const key = legPoolKey(leg, date);
            const split = discoverySet.has(date) ? "discovery" : "holdout";
            const fk = `${family}|${split}`;
            const keys = familyKeys.get(fk) ?? new Set();
            if (keys.has(key)) continue;
            keys.add(key);
            familyKeys.set(fk, keys);
            legRows.push({
              key: `${family}|${key}`,
              date,
              family,
              price: priced.price,
              hit,
              profit,
              gameId: leg.gameId,
              bookie: priced.bookie,
              playerId: leg.playerId,
              firstRung: firstIds.has(leg.id),
              market: leg.market,
              starterAbsent: meta.starterAbsent,
              absencePhase: meta.absencePhase,
            });
        }
      }
    }
  } finally {
    setAbsenceAngleEngineOverride(null);
    clearBacktestArmOverrides();
  }

  const families = summarizeFamilies(legRows, discoverySet, holdoutSet);
  const rowMap = familyRowCountMap(families);
  if (options?.requireBaseFamilies !== false) {
    assertRequestedBaseFamiliesPresent(rowMap);
  }

  const candidates = families.filter((f) => {
    if (f.discoveryLegs < 150 || f.holdoutLegs < 60) return false;
    if (f.discoveryRoi <= 0 || f.holdoutRoi <= 0) return false;
    const discKeys = familyKeys.get(`${f.family}|discovery`) ?? new Set();
    const holdKeys = familyKeys.get(`${f.family}|holdout`) ?? new Set();
    for (const other of families) {
      if (other.family === f.family) continue;
      const oDisc = familyKeys.get(`${other.family}|discovery`) ?? new Set();
      const oHold = familyKeys.get(`${other.family}|holdout`) ?? new Set();
      if (isSubSliceOf(discKeys, oDisc) && isSubSliceOf(holdKeys, oHold)) {
        return false;
      }
    }
    return true;
  });

  const multiCards: MultiCardStats[] = [];
  for (const c of candidates.slice(0, 12)) {
    const rows = legRows.filter((r) => r.family === c.family);
    for (const n of [2, 3] as const) {
      const m = multiCardRoiForFamily(rows, discoverySet, holdoutSet, n);
      if (m && (m.discoveryMultis > 0 || m.holdoutMultis > 0)) multiCards.push(m);
    }
  }

  const baseFamilyCounts = [...rowMap.entries()]
    .filter(([f]) => !f.startsWith("combo_") && !f.startsWith("stat_"))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([family, c]) => ({ family, discovery: c.discovery, holdout: c.holdout }));

  const nearMissPerSlate = perSlateRoiForFamily(
    legRows.filter((r) => r.family === NEAR_MISS_FAMILY),
    discoverySet
  );

  const focusSections = focusFamilySections(
    legRows,
    ["abs_engine_R1", "abs_engine_R2", "opp_absence"],
    discoverySet
  );
  const focusMarkdown = formatFocusMarkdown(focusSections);

  return {
    generatedAt: new Date().toISOString(),
    slateCount: slateDates.length,
    discoverySlates: discovery,
    holdoutSlates: holdout,
    pitCitations,
    missingFamilyCauses: ANGLE_DISCOVERY_MISSING_CAUSES,
    totalFamilies: families.length,
    totalLegRows: legRows.length,
    families,
    candidates,
    multiCards,
    pitViolations,
    baseFamilyCounts,
    priceBandView: summarizePriceBandView(legRows, discoverySet, holdoutSet),
    nearMissPerSlate,
    nearMissFamily: NEAR_MISS_FAMILY,
    focusMarkdown,
  };
}