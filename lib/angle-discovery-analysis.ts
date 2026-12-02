import fs from "fs";
import { backtest17SlateDates } from "./backtest-slate-range.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import { pitInjurySnapshotForSlate } from "./backtest-pit-injuries.js";
import { applyPlaybookTagsOffline } from "./playbook-offline-pool.js";
import {
  bootstrapStemPicksFromHistoryOdds,
  picksFromHistoryOddsMap,
} from "./offline-slate-bootstrap.js";
import { readHistoryInjuries } from "./history-odds-map.js";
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
import { buildAngleFirstContext } from "./angle-first-official.js";
import {
  applyBacktestPlaybookArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { setAbsenceAngleEngineOverride } from "./absence-angle-config.js";
import { discoveryHoldoutSplit } from "./angle-discovery-split.js";
import { discoveryBestAuPrice } from "./angle-discovery-price.js";
import {
  angleFamiliesBaseline,
  angleFamiliesForLeg,
  isSubSliceOf,
  legPoolKey,
} from "./angle-discovery-families.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import {
  summarizeFamilies,
  multiCardRoiForFamily,
  type LegRow,
  type FamilySplitStats,
  type MultiCardStats,
} from "./angle-discovery-stats.js";
export type AngleDiscoveryReport = {
  generatedAt: string;
  slateCount: number;
  discoverySlates: string[];
  holdoutSlates: string[];
  pitCitations: string[];
  totalFamilies: number;
  totalLegRows: number;
  families: FamilySplitStats[];
  candidates: FamilySplitStats[];
  multiCards: MultiCardStats[];
  pitViolations: { date: string; n: number }[];
};

function pitInjuriesFast(dataRoot: string, date: string): InjuryEntry[] | null {
  const hist = readHistoryInjuries<InjuryEntry[]>(dataRoot, date);
  if (hist?.length) return hist;
  const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
  return pit.ok ? pit.injuries : null;
}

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

export function runAngleDiscoveryAnalysis(dataRoot: string): AngleDiscoveryReport {
  const slateDates = backtest17SlateDates(dataRoot).sort();
  const { discovery, holdout } = discoveryHoldoutSplit(slateDates);
  const discoverySet = new Set(discovery);
  const holdoutSet = new Set(holdout);
  const cache = loadCache(dataRoot);
  const historyLegs = historyLegsFromData();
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
  ];

  const legRows: LegRow[] = [];
  const pitViolations: { date: string; n: number }[] = [];
  const familyKeys = new Map<string, Set<string>>();

  for (const engineOn of [true, false] as const) {
    applyBacktestPlaybookArm();
    setAbsenceAngleEngineOverride(engineOn);
    try {
      for (const date of slateDates) {
        const injuries = pitInjuriesFast(dataRoot, date);
        if (!injuries) continue;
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
        const taggedStems = applyPlaybookTagsOffline({
          picks: stems,
          injuries,
          logsByPlayer: pitLogs,
          slate,
          rootDir: BACKTEST_REPO_ROOT,
          slateDate: date,
        });
        const playByPlayer = new Map<string, string>();
        for (const s of taggedStems) {
          const play = playbookPlayFromLeg(s);
          if (play) playByPlayer.set(s.playerId, `playbook:${play}`);
        }
        const picks = picksStem.map((p) => {
          const tag = playByPlayer.get(p.playerId);
          if (!tag) return p;
          const clone = structuredClone(p);
          if (!clone.tags.includes(tag)) clone.tags.push(tag);
          return clone;
        });
        const ctx = buildAngleFirstContext({
          picks,
          injuries,
          logsByPlayer: pitLogs,
        });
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

        for (const leg of picks) {
          const priced = discoveryBestAuPrice(leg, historyOdds);
          if (!priced) continue;
          const result = settleLegResult(date, leg, historyLegs, logsByPlayer);
          if (!result) continue;
          const implied = 1 / priced.price;
          const families = playbookPlayFromLeg(leg)
            ? angleFamiliesForLeg({
                leg,
                ctx,
                engineTagged: engineOn,
                impliedFromPrice: implied,
              })
            : angleFamiliesBaseline(leg, implied);
          const hit = result === "hit";
          const profit = hit ? priced.price - 1 : -1;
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
            });
          }
        }
      }
    } finally {
      setAbsenceAngleEngineOverride(null);
      clearBacktestArmOverrides();
    }
  }

  const families = summarizeFamilies(legRows, discoverySet, holdoutSet);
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

  return {
    generatedAt: new Date().toISOString(),
    slateCount: slateDates.length,
    discoverySlates: discovery,
    holdoutSlates: holdout,
    pitCitations,
    totalFamilies: families.length,
    totalLegRows: legRows.length,
    families,
    candidates,
    multiCards,
    pitViolations,
  };
}