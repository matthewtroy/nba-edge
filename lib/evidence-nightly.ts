import fs from "fs";
import path from "path";
import type { HistoryLeg, InjuryEntry, PickLeg, SlateGame } from "./types.js";
import { slateDataDir } from "./data-index.js";
import { loadGameLogCache } from "./game-log-cache.js";
import {
  settledAngleRows,
  summarizeEvidenceTable,
  summarizeValueOnlyEvidence,
  type EvidenceBucket,
} from "./angle-history-mapper.js";
import { buildPitLogsMap, assertPointInTimeInputs } from "./point-in-time-audit.js";
import { readRostersFile } from "./rosters-file.js";
import { teamIdFromSlate, playerMetaFromRosters } from "./rosters-lookup.js";
import {
  EVIDENCE_DIR,
  type EvidenceSummaryFile,
  type SlateEvidenceFile,
  emptyEvidenceBucketTotals,
  emptyValueOnlyBuckets,
} from "./evidence-file.js";

function readJson<T>(p: string): T | null {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

function mergeBucketTotals(
  acc: Record<EvidenceBucket, ReturnType<typeof emptyEvidenceBucketTotals>>,
  add: Record<EvidenceBucket, ReturnType<typeof emptyEvidenceBucketTotals>>
): void {
  for (const b of Object.keys(acc) as EvidenceBucket[]) {
    const a = acc[b];
    const x = add[b];
    a.legs += x.legs;
    a.hits += x.hits;
    a.roi += x.roi;
    a.avgModelP += x.avgModelP * x.legs;
    a.clvSamples += x.clvSamples;
    a.clvAvg += x.clvAvg * x.clvSamples;
  }
}

function finalizeBuckets(
  acc: Record<EvidenceBucket, ReturnType<typeof emptyEvidenceBucketTotals>>
): Record<EvidenceBucket, ReturnType<typeof emptyEvidenceBucketTotals>> {
  for (const b of Object.keys(acc) as EvidenceBucket[]) {
    const c = acc[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
    c.clvAvg = c.clvSamples ? c.clvAvg / c.clvSamples : 0;
  }
  return acc;
}

function playerMetaFromSlate(
  picks: PickLeg[],
  slate: SlateGame[],
  cache: ReturnType<typeof loadGameLogCache>,
  rosters: ReturnType<typeof readRostersFile>
): Map<string, { defendingTeamId?: string; position?: string }> {
  const meta = new Map<string, { defendingTeamId?: string; position?: string }>();
  for (const p of picks) {
    const game = slate.find((g) => g.id === p.gameId);
    const home = game?.homeTeam === p.team;
    const teamId = game ? teamIdFromSlate(p.team, p.gameId, slate) : undefined;
    const rosterPos = playerMetaFromRosters(rosters, p.playerId, teamId)?.position;
    meta.set(p.playerId, {
      position: rosterPos ?? cache[p.playerId]?.position,
      defendingTeamId: home ? game?.awayTeamId : game?.homeTeamId,
    });
  }
  return meta;
}

export function buildSlateEvidence(input: {
  slateDate: string;
  picks: PickLeg[];
  slate: SlateGame[];
  injuries: InjuryEntry[];
  historyLegs: HistoryLeg[];
  dataRoot: string;
}): SlateEvidenceFile {
  const cache = loadGameLogCache(input.dataRoot);
  const rosters = readRostersFile(input.dataRoot);
  const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(logsFromCache, input.slateDate);
  const pit = assertPointInTimeInputs({
    slateDate: input.slateDate,
    slate: input.slate,
    logsByPlayer,
    injuries: input.injuries,
    picks: input.picks,
  });
  const rows = settledAngleRows({
    date: input.slateDate,
    historyLegs: input.historyLegs,
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer,
    playerMeta: playerMetaFromSlate(input.picks, input.slate, cache, rosters),
  });
  const ev = summarizeEvidenceTable(rows);
  const vo = summarizeValueOnlyEvidence(input.picks, rows);
  return {
    slateDate: input.slateDate,
    writtenAt: new Date().toISOString(),
    pitOk: pit.ok,
    pitViolations: pit.violations,
    legCount: rows.filter((r) => r.matchedPick && r.result !== "other").length,
    note: ev.note,
    valueOnly: vo,
    combined: ev.combined,
    byMarket: ev.byMarket,
  };
}

export function writeSlateEvidenceFile(dataRoot: string, file: SlateEvidenceFile): string {
  const dir = path.join(dataRoot, EVIDENCE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${file.slateDate}.json`);
  fs.writeFileSync(out, JSON.stringify(file, null, 2));
  return out;
}

export function rebuildEvidenceSummary(dataRoot: string): EvidenceSummaryFile {
  const dir = path.join(dataRoot, EVIDENCE_DIR);
  const slates: string[] = [];
  const combined = {
    ABSENCE: emptyEvidenceBucketTotals(),
    ROLE: emptyEvidenceBucketTotals(),
    MATCHUP_ONLY: emptyEvidenceBucketTotals(),
    PRICE_ONLY: emptyEvidenceBucketTotals(),
  };
  const valueOnly = emptyValueOnlyBuckets();
  const byMarketMap = new Map<string, (typeof combined)["ABSENCE"] & { bucket: EvidenceBucket; market: string }>();

  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".json") || name === "summary.json") continue;
      const slateDate = name.replace(/\.json$/, "");
      const file = readJson<SlateEvidenceFile>(path.join(dir, name));
      if (!file) continue;
      slates.push(slateDate);
      mergeBucketTotals(combined, file.combined);
      for (const b of Object.keys(valueOnly) as EvidenceBucket[]) {
        const v = file.valueOnly[b];
        valueOnly[b].legs += v.legs;
        valueOnly[b].hits += v.hits;
        valueOnly[b].roi += v.roi;
        valueOnly[b].avgModelP += v.avgModelP * v.legs;
      }
      for (const row of file.byMarket) {
        const key = `${row.bucket}|${row.market}`;
        const cur = byMarketMap.get(key) ?? {
          bucket: row.bucket,
          market: row.market,
          ...emptyEvidenceBucketTotals(),
        };
        cur.legs += row.legs;
        cur.hits += row.hits;
        cur.roi += row.roi;
        cur.avgModelP += row.avgModelP * row.legs;
        cur.clvSamples += row.clvSamples;
        cur.clvAvg += row.clvAvg * row.clvSamples;
        byMarketMap.set(key, cur);
      }
    }
  }

  slates.sort();
  finalizeBuckets(combined);
  for (const b of Object.values(valueOnly)) {
    b.hitRate = b.legs ? b.hits / b.legs : 0;
    b.avgModelP = b.legs ? b.avgModelP / b.legs : 0;
  }

  const legCount = Object.values(combined).reduce((s, c) => s + c.legs, 0);
  const byMarket = [...byMarketMap.values()]
    .map((row) => ({
      bucket: row.bucket,
      market: row.market,
      legs: row.legs,
      hits: row.hits,
      hitRate: row.legs ? row.hits / row.legs : 0,
      avgModelP: row.legs ? row.avgModelP / row.legs : 0,
      roi: row.roi,
      clvSamples: row.clvSamples,
      clvAvg: row.clvSamples ? row.clvAvg / row.clvSamples : 0,
    }))
    .sort((a, b) => b.legs - a.legs);

  const summary: EvidenceSummaryFile = {
    updatedAt: new Date().toISOString(),
    slateCount: slates.length,
    legCount,
    slates,
    note: "Value-only ROI uses EV≥8% legs; combined includes all matched history legs on slate.",
    valueOnly,
    combined: finalizeBuckets(combined),
    byMarket,
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify(summary, null, 2));
  return summary;
}

export function appendNightlyEvidenceForSlate(rootDir: string, slateDate: string): SlateEvidenceFile | null {
  const dataRoot = path.join(rootDir, "public/data");
  const slateDir = slateDataDir(dataRoot, slateDate);
  const picks = readJson<PickLeg[]>(path.join(slateDir, "picks.json"));
  const slate = readJson<SlateGame[]>(path.join(slateDir, "slate.json"));
  const injuries = readJson<InjuryEntry[]>(path.join(slateDir, "injuries.json")) ?? [];
  const history = readJson<{ legs: HistoryLeg[] }>(path.join(dataRoot, "history.json"));
  if (!picks?.length || !slate?.length || !history?.legs?.length) return null;

  const file = buildSlateEvidence({
    slateDate,
    picks,
    slate,
    injuries,
    historyLegs: history.legs,
    dataRoot,
  });
  writeSlateEvidenceFile(dataRoot, file);
  rebuildEvidenceSummary(dataRoot);
  return file;
}