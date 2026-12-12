#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import type { PickLeg } from "../lib/types.js";
import type { ClvLegRecord, ClvStoreFile } from "../lib/clv-store.js";
import type { ResultsJson } from "../lib/results-types.js";
import type { CardLegResult } from "../lib/settle-core.js";
import {
  LINE_VS_LADDER_CUTOFF_SLATE,
  classifyPublishedLineKind,
  publishedLineKindFromRung,
  type PublishedLineKind,
} from "../lib/line-vs-ladder.js";
import { sameBookClvForRecord } from "../lib/clv-aggregate.js";
import { legBeatClose } from "../lib/clv-math.js";
import { resolveDataGitRef } from "../lib/restore-data-branch.js";
import { normalizeResultsMarketKey } from "../lib/extra-single-value-legs.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TODAY = "2026-12-13";
const OUT = path.join(root, "docs", "analysis", `line-vs-ladder-${TODAY}.md`);
const STORE_PROOF = path.join(
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d",
  "internal",
  "line-vs-ladder-analysis.md"
);
const SUBAGENT = "bc-a65df4ff-c7ca-5654-ae70-a7e789c3622f";
const MIN_GROUP_LEGS = 30;

type AnalysisLeg = {
  id: string;
  slateDate: string;
  betType: string;
  market: string;
  line: number;
  lineKind: PublishedLineKind;
  result: CardLegResult;
  probability: number;
  price: number;
  clv: number | null;
  beatClose: boolean | null;
};

type GroupKey = string;

type GroupMetrics = {
  key: GroupKey;
  betType: string;
  market: string;
  lineKind: PublishedLineKind;
  legs: number;
  hitRate: number | null;
  avgModelP: number | null;
  calibrationGap: number | null;
  avgClv: number | null;
  beatClosePct: number | null;
  flatRoi: number | null;
  flaggedSmall: boolean;
};

function gitShowJson<T>(dataRef: string, rel: string): T | null {
  try {
    const raw = execFileSync("git", ["show", `${dataRef}:${rel}`], {
      cwd: root,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return JSON.parse(raw.toString()) as T;
  } catch {
    return null;
  }
}

function loadPicksForSlate(dataRef: string, slateDate: string): PickLeg[] | null {
  const local = path.join(root, "public/data", slateDate, "picks.json");
  if (fs.existsSync(local)) {
    return JSON.parse(fs.readFileSync(local, "utf8")) as PickLeg[];
  }
  return gitShowJson<PickLeg[]>(dataRef, `public/data/${slateDate}/picks.json`);
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function pct(n: number, d: number): number | null {
  if (!d) return null;
  return n / d;
}

function groupMetrics(rows: AnalysisLeg[]): GroupMetrics[] {
  const buckets = new Map<GroupKey, AnalysisLeg[]>();
  for (const row of rows) {
    const market = normalizeResultsMarketKey(row.market);
    const key = `${row.betType}|${market}|${row.lineKind}`;
    const list = buckets.get(key) ?? [];
    list.push({ ...row, market });
    buckets.set(key, list);
  }

  const out: GroupMetrics[] = [];
  for (const [key, legs] of buckets) {
    const [betType, market, lineKind] = key.split("|") as [string, string, PublishedLineKind];
    const decided = legs.filter((l) => l.result === "won" || l.result === "lost");
    const hits = decided.filter((l) => l.result === "won").length;
    const hitRate = pct(hits, decided.length);
    const avgModelP = avg(decided.map((l) => l.probability));
    const calibrationGap =
      hitRate != null && avgModelP != null ? hitRate - avgModelP : null;
    const clvVals = legs.map((l) => l.clv).filter((v): v is number => v != null);
    const avgClv = avg(clvVals);
    const beatDenom = legs.filter((l) => l.beatClose != null).length;
    const beatNum = legs.filter((l) => l.beatClose === true).length;
    const beatClosePct = pct(beatNum, beatDenom);
    let staked = 0;
    let profit = 0;
    for (const l of decided) {
      staked += 1;
      profit += l.result === "won" ? l.price - 1 : -1;
    }
    const flatRoi = staked ? profit / staked : null;
    out.push({
      key,
      betType,
      market,
      lineKind,
      legs: legs.length,
      hitRate,
      avgModelP,
      calibrationGap,
      avgClv,
      beatClosePct,
      flatRoi,
      flaggedSmall: legs.length < MIN_GROUP_LEGS,
    });
  }
  out.sort(
    (a, b) =>
      a.betType.localeCompare(b.betType) ||
      a.market.localeCompare(b.market) ||
      a.lineKind.localeCompare(b.lineKind)
  );
  return out;
}

function mdTable(headers: string[], rows: string[][]): string {
  if (!rows.length) return "_No rows._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

function fmtPct(v: number | null, digits = 1): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtNum(v: number | null, digits = 3): string {
  if (v == null || Number.isNaN(v)) return "—";
  return v.toFixed(digits);
}

function enrichClv(row: AnalysisLeg, rec: ClvLegRecord | undefined): AnalysisLeg {
  if (!rec) return { ...row, clv: null, beatClose: null };
  const clv = sameBookClvForRecord(rec);
  const beatClose =
    rec.closingPrice != null && rec.publishedPrice > 1
      ? legBeatClose(rec.publishedPrice, rec.closingPrice)
      : null;
  return { ...row, clv, beatClose };
}

function collectLegs(
  results: ResultsJson,
  clv: ClvStoreFile,
  dataRef: string | null
): AnalysisLeg[] {
  const picksCache = new Map<string, PickLeg[] | null>();
  const getPicks = (slateDate: string) => {
    if (!picksCache.has(slateDate)) {
      picksCache.set(slateDate, dataRef ? loadPicksForSlate(dataRef, slateDate) : null);
    }
    return picksCache.get(slateDate);
  };

  const rows: AnalysisLeg[] = [];
  const seen = new Set<string>();

  for (const leg of results.official?.legs ?? []) {
    const picks = getPicks(leg.slateDate);
    const bookie = leg.bestBookie ?? "Sportsbet";
    const pick = picks?.find((p) => p.id === leg.id);
    const lineKind =
      pick && picks?.length
        ? classifyPublishedLineKind(pick, picks, bookie)
        : "LADDER";
    const price = leg.bestPrice ?? pick?.bestPrice ?? 2;
    const key = `${leg.slateDate}|${leg.id}|${leg.betType}`;
    seen.add(key);
    rows.push(
      enrichClv(
        {
          id: leg.id,
          slateDate: leg.slateDate,
          betType: leg.betType,
          market: leg.market,
          line: leg.line,
          lineKind,
          result: leg.result,
          probability: leg.probability,
          price,
          clv: null,
          beatClose: null,
        },
        clv.legs[leg.id]
      )
    );
  }

  for (const leg of results.picksTab?.legs ?? []) {
    const key = `${leg.slateDate}|${leg.id}|Picks tab`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(
      enrichClv(
        {
          id: leg.id,
          slateDate: leg.slateDate,
          betType: "Picks tab",
          market: leg.market,
          line: leg.line,
          lineKind: publishedLineKindFromRung(leg.rung),
          result: leg.result,
          probability: 0,
          price: leg.price,
          clv: null,
          beatClose: null,
        },
        clv.legs[leg.id]
      )
    );
  }

  for (const rec of Object.values(clv.legs)) {
    if (!rec.groups?.includes("officialCard")) continue;
    const key = `${rec.slateDate}|${rec.legId}|clv`;
    if ([...seen].some((k) => k.startsWith(`${rec.slateDate}|${rec.legId}|`))) continue;
    const picks = getPicks(rec.slateDate);
    const bookie = rec.publishedBookie || "Sportsbet";
    const pick = picks?.find((p) => p.id === rec.legId);
    const lineKind =
      pick && picks
        ? classifyPublishedLineKind(pick, picks, bookie)
        : "LADDER";
    rows.push(
      enrichClv(
        {
          id: rec.legId,
          slateDate: rec.slateDate,
          betType: "CLV officialCard",
          market: rec.market ?? pick?.market ?? "?",
          line: pick?.line ?? 0,
          lineKind,
          result: "pending",
          probability: rec.probability ?? pick?.probability ?? 0,
          price: rec.publishedPrice,
          clv: null,
          beatClose: null,
        },
        rec
      )
    );
  }

  for (const row of rows) {
    if (row.probability > 0) continue;
    const rec = clv.legs[row.id];
    if (rec?.probability != null) row.probability = rec.probability;
  }

  return rows;
}

function mainPlayDecision(metrics: GroupMetrics[]): {
  decision: "change" | "inconclusive";
  reason: string;
} {
  const mp = metrics.filter((m) => m.betType === "mainPlay");
  const line = mp.filter((m) => m.lineKind === "LINE");
  const ladder = mp.filter((m) => m.lineKind === "LADDER");
  const lineLegs = line.reduce((a, m) => a + m.legs, 0);
  const ladderLegs = ladder.reduce((a, m) => a + m.legs, 0);
  if (lineLegs < MIN_GROUP_LEGS || ladderLegs < MIN_GROUP_LEGS) {
    return {
      decision: "inconclusive",
      reason: `Main Play sample too small (LINE legs ${lineLegs}, LADDER legs ${ladderLegs}; need ≥${MIN_GROUP_LEGS} each).`,
    };
  }
  const agg = (rows: GroupMetrics[]) => {
    let legs = 0;
    let hit = 0;
    let decided = 0;
    let pSum = 0;
    const clv: number[] = [];
    for (const m of rows) {
      legs += m.legs;
      if (m.hitRate != null && m.avgModelP != null) {
        const d = Math.round(m.legs * (m.hitRate || 0) + m.legs * (1 - (m.hitRate || 0)));
        decided += d;
        hit += Math.round(m.legs * m.hitRate);
        pSum += m.avgModelP * m.legs;
      }
      if (m.avgClv != null) for (let i = 0; i < m.legs; i++) clv.push(m.avgClv);
    }
    return {
      legs,
      hitRate: decided ? hit / decided : null,
      avgModelP: legs ? pSum / legs : null,
      avgClv: avg(clv),
    };
  };
  const a = agg(line);
  const b = agg(ladder);
  const calA =
    a.hitRate != null && a.avgModelP != null ? a.hitRate - a.avgModelP : null;
  const calB =
    b.hitRate != null && b.avgModelP != null ? b.hitRate - b.avgModelP : null;
  if (a.avgClv == null || b.avgClv == null || calA == null || calB == null) {
    return { decision: "inconclusive", reason: "Missing CLV or calibration on Main Play LINE/LADDER pools." };
  }
  const lineWinsClv = a.avgClv > b.avgClv;
  const lineWinsCal = calA > calB;
  if (lineWinsClv && lineWinsCal) {
    return {
      decision: "change",
      reason: `Main Play LINE beats LADDER on avg CLV (${fmtNum(a.avgClv)} vs ${fmtNum(b.avgClv)}) and calibration gap (${fmtNum(calA)} vs ${fmtNum(calB)}).`,
    };
  }
  return {
    decision: "inconclusive",
    reason: `Main Play LINE does not beat LADDER on both CLV (${fmtNum(a.avgClv)} vs ${fmtNum(b.avgClv)}) and calibration gap (${fmtNum(calA)} vs ${fmtNum(calB)}).`,
  };
}

function metricsTable(metrics: GroupMetrics[]): string[][] {
  return metrics.map((m) => [
    m.betType,
    m.market,
    m.lineKind,
    String(m.legs),
    m.flaggedSmall ? "⚠" : "",
    fmtPct(m.hitRate),
    fmtPct(m.avgModelP),
    fmtNum(m.calibrationGap),
    fmtNum(m.avgClv),
    fmtPct(m.beatClosePct),
    fmtPct(m.flatRoi),
  ]);
}

function run(): void {
  const dataRoot = path.join(root, "public/data");
  const results = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "results.json"), "utf8")
  ) as ResultsJson;
  const clv = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "clv-legs.json"), "utf8")
  ) as ClvStoreFile;
  const dataRef = resolveDataGitRef(root);

  const all = collectLegs(results, clv, dataRef);
  const before = all.filter((l) => l.slateDate < LINE_VS_LADDER_CUTOFF_SLATE);
  const after = all.filter((l) => l.slateDate >= LINE_VS_LADDER_CUTOFF_SLATE);

  const metricsAll = groupMetrics(all);
  const decision = mainPlayDecision(metricsAll);

  const mpLine = all.filter((l) => l.betType === "mainPlay" && l.lineKind === "LINE").length;
  const mpLadder = all.filter((l) => l.betType === "mainPlay" && l.lineKind === "LADDER").length;

  const lines: string[] = [
    `# Line vs ladder — published legs (${TODAY})`,
    "",
    "## Method",
    "",
    "- **Sources:** results.json official legs + Picks tab freeze; clv-legs.json for CLV; per-slate picks.json from data branch (git show) for ladder position.",
    "- **LINE:** lowest $1.50+ rung for player+market at the publish bookie (picksTabRungPosition → lowest). **LADDER:** higher rung on the same ladder.",
    "- **Split:** bet type × market × LINE/LADDER.",
    `- **Window cut:** before/after **${LINE_VS_LADDER_CUTOFF_SLATE}** (record start / post–6 Dec system). Groups with **<${MIN_GROUP_LEGS} legs** flagged (⚠).`,
    "- **Flat ROI:** $1 flat stake per decided leg (win pays decimal−1).",
    "",
    "## Decision (Main Play builder)",
    "",
    `**${decision.decision.toUpperCase()}** — ${decision.reason}`,
    "",
    decision.decision === "change"
      ? "Would add `MAIN_PLAY_LINE_ONLY_*` in `lib/line-vs-ladder.ts` and prefer lowest main-line rung in $1.60–$2.20 in `selectBuilderRungAtBookie` / Main Play pool."
      : "No Main Play builder change on this evidence.",
    "",
    `Main Play leg counts (official results): **LINE ${mpLine}**, **LADDER ${mpLadder}** (need ≥${MIN_GROUP_LEGS} each for a LINE-only switch).`,
    "",
    "## All published legs (official + Picks tab + CLV officialCard)",
    "",
    mdTable(
      ["Bet type", "Market", "Kind", "Legs", "", "Hit%", "Avg p", "Cal gap", "Avg CLV", "Beat close", "Flat ROI"],
      metricsTable(metricsAll)
    ),
    "",
    `### Before ${LINE_VS_LADDER_CUTOFF_SLATE}`,
    "",
    mdTable(
      ["Bet type", "Market", "Kind", "Legs", "", "Hit%", "Avg p", "Cal gap", "Avg CLV", "Beat close", "Flat ROI"],
      metricsTable(metricsBefore)
    ),
    "",
    `### Since ${LINE_VS_LADDER_CUTOFF_SLATE}`,
    "",
    mdTable(
      ["Bet type", "Market", "Kind", "Legs", "", "Hit%", "Avg p", "Cal gap", "Avg CLV", "Beat close", "Flat ROI"],
      metricsTable(metricsAfter)
    ),
    "",
    "## Main Play summary (LINE vs LADDER, all markets pooled)",
    "",
  ];

  function mainPlayPooledTable(rows: AnalysisLeg[]): string[][] {
    return (["LINE", "LADDER"] as const).map((kind) => {
      const subset = rows.filter((l) => l.lineKind === kind);
      const [m] = groupMetrics(
        subset.map((l) => ({ ...l, betType: "mainPlayPooled", market: "all" }))
      );
      if (!m) return [kind, "0", "—", "—", "—", "—", "—", "—"];
      return [
        kind,
        String(m.legs),
        fmtPct(m.hitRate),
        fmtPct(m.avgModelP),
        fmtNum(m.calibrationGap),
        fmtNum(m.avgClv),
        fmtPct(m.beatClosePct),
        fmtPct(m.flatRoi),
      ];
    });
  }

  for (const period of [
    { label: "All", rows: all.filter((l) => l.betType === "mainPlay") },
    { label: `Before ${LINE_VS_LADDER_CUTOFF_SLATE}`, rows: before.filter((l) => l.betType === "mainPlay") },
    { label: `Since ${LINE_VS_LADDER_CUTOFF_SLATE}`, rows: after.filter((l) => l.betType === "mainPlay") },
  ]) {
    lines.push(`**${period.label}**`);
    lines.push(
      mdTable(
        ["Kind", "Legs", "Hit%", "Avg p", "Cal gap", "Avg CLV", "Beat close", "Flat ROI"],
        mainPlayPooledTable(period.rows)
      )
    );
    lines.push("");
  }

  lines.push("## WHERE TO LOOK");
  lines.push("");
  lines.push("| Piece | Path |");
  lines.push("| --- | --- |");
  lines.push("| Classification constants | `lib/line-vs-ladder.ts` |");
  lines.push("| Rung position (LINE = lowest $1.50+) | `lib/picks-tab-freeze.ts` `picksTabRungPosition` |");
  lines.push("| Main Play rung pick today | `lib/playbook/builder-rung-gates.ts` `selectBuilderRungAtBookie` |");
  lines.push("| Regenerate this doc | `npx tsx scripts/line-vs-ladder-analysis-doc.ts` |");
  lines.push("| Settled official legs | `public/data/results.json` → `official.legs` (data branch) |");

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n"));

  const storeBody = [
    "---",
    "cursor:",
    `  subagentId: "${SUBAGENT}"`,
    "---",
    "",
    `Proof copy of [\`docs/analysis/line-vs-ladder-${TODAY}.md\`](file://${OUT}).`,
    "",
    `Decision: **${decision.decision}**. Main Play LINE/LADDER legs: ${mpLine}/${mpLadder}.`,
    "",
  ].join("\n");
  fs.mkdirSync(path.dirname(STORE_PROOF), { recursive: true });
  fs.writeFileSync(STORE_PROOF, storeBody + fs.readFileSync(OUT, "utf8"));

  console.log(`Wrote ${OUT}`);
  console.log(`Decision: ${decision.decision} — ${decision.reason}`);
}

run();