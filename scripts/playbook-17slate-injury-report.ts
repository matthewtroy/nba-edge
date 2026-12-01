#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBacktest17SlateReport } from "../lib/backtest-17slate-report.js";
import { tryFromDataBranch } from "../lib/backtest-data-read.js";
import { loadInjuryReportsForSlate } from "../lib/historical-injury-report-store.js";
import type { EvidenceBucketTotals } from "../lib/evidence-file.js";
import type { BacktestBucketViews } from "../lib/backtest-scoring.js";
import type { Backtest17SlateTables } from "../lib/backtest-17slate-report.js";
import { REPORT_PLAYBOOK_IDS, PLAYBOOK_PLAY_LABELS } from "../lib/playbook/play-ids.js";

const STORE_REPORT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-17slate-injury-backfill-report.md";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function mdTable(headers: string[], rows: string[][]): string {
  if (!rows.length) return "_No rows._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function fmtRoi(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function bucketLine(label: string, t: EvidenceBucketTotals): string {
  if (!t.legs) return `**${label}:** —`;
  return `**${label}:** ${t.legs} legs · hit ${fmtPct(t.hitRate)} · ROI ${fmtRoi(t.legs ? t.roi / t.legs : 0)}`;
}

function angleSurfaceRows(b: BacktestBucketViews, arm: string): string[][] {
  const tierRows: string[][] = [];
  for (const [tier, t] of Object.entries(b.byTier)) {
    if (!t.legs) continue;
    tierRows.push([arm, `tier:${tier}`, String(t.legs), fmtPct(t.hitRate), fmtRoi(t.legs ? t.roi / t.legs : 0)]);
  }
  for (const [angle, t] of Object.entries(b.byAngle)) {
    if (!t.legs) continue;
    tierRows.push([arm, `angle:${angle}`, String(t.legs), fmtPct(t.hitRate), fmtRoi(t.legs ? t.roi / t.legs : 0)]);
  }
  tierRows.push([
    arm,
    "officialCard",
    String(b.officialCard.legs),
    fmtPct(b.officialCard.hitRate),
    fmtRoi(b.officialCard.legs ? b.officialCard.roi / b.officialCard.legs : 0),
  ]);
  tierRows.push([
    arm,
    "valueEv8",
    String(b.valueEv8.legs),
    fmtPct(b.valueEv8.hitRate),
    fmtRoi(b.valueEv8.legs ? b.valueEv8.roi / b.valueEv8.legs : 0),
  ]);
  return tierRows;
}

type ResultsFile = {
  official?: {
    last14d?: { date: string; bets: ResultsBet[] }[];
  };
};

type ResultsBet = {
  slateDate: string;
  result: string;
  stakeUnits?: number;
  profitUnits?: number | null;
};

function resultsBySlate(slates: string[]): Map<string, { bets: number; staked: number; profit: number }> {
  const out = new Map<string, { bets: number; staked: number; profit: number }>();
  try {
    const raw = tryFromDataBranch("public/data/results.json");
    if (!raw) return out;
    const file = JSON.parse(raw) as ResultsFile;
    for (const day of file.official?.last14d ?? []) {
      for (const b of day.bets ?? []) {
        if (!slates.includes(b.slateDate) || b.result === "pending") continue;
        const cur = out.get(b.slateDate) ?? { bets: 0, staked: 0, profit: 0 };
        cur.bets += 1;
        cur.staked += b.stakeUnits ?? 0;
        cur.profit += b.profitUnits ?? 0;
        out.set(b.slateDate, cur);
      }
    }
  } catch {
    /* missing */
  }
  return out;
}

function parseModelSanityFromLog(logPath: string): string[] {
  if (!fs.existsSync(logPath)) return [];
  const lines = fs.readFileSync(logPath, "utf8").split("\n");
  const byDate = new Map<string, string>();
  let curDate = "";
  for (const line of lines) {
    const dm = line.match(/injury-angle legs \((\d{4}-\d{2}-\d{2})\)/);
    if (dm) curDate = dm[1]!;
    const sm = line.match(/model sanity: (\d+)\/(\d+) failed(.*)/);
    if (sm && curDate) {
      byDate.set(
        curDate,
        `${curDate}: ${sm[1]}/${sm[2]} failed${sm[3] ?? ""}`.trim()
      );
    }
  }
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);
}

async function perSlateLiveOfficialPnl(
  slates: string[]
): Promise<Map<string, { bets: number; units: number }>> {
  const { runOfflineSlate } = await import("../lib/model-calibration-offline.js");
  const { loadGameLogCache, gameLogCachePath } = await import("../lib/game-log-cache.js");
  const { applyBacktestLiveArm, clearBacktestArmOverrides } = await import(
    "../lib/backtest-arm-overrides.js"
  );
  const { officialCardPnlFromHistory, countOfficialCardBets } = await import(
    "../lib/backtest-scoring.js"
  );
  const { historyLegsFromData } = await import("../lib/model-calibration-offline.js");
  const cache = fs.existsSync(gameLogCachePath(dataRoot))
    ? loadGameLogCache(dataRoot)
    : JSON.parse(tryFromDataBranch("public/data/game-log-cache.json")!);
  let historyLegs: import("../lib/types.js").HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    historyLegs = [];
  }
  const byDate = new Map<string, import("../lib/types.js").HistoryLeg[]>();
  for (const h of historyLegs) {
    const arr = byDate.get(h.date) ?? [];
    arr.push(h);
    byDate.set(h.date, arr);
  }
  applyBacktestLiveArm();
  const out = new Map<string, { bets: number; units: number }>();
  try {
    for (const d of slates) {
      try {
        const { picks, multis } = runOfflineSlate(d, cache, { dataRoot });
        const dayHistory = byDate.get(d) ?? [];
        const pnl = officialCardPnlFromHistory({
          date: d,
          multis,
          picks,
          historyLegs: dayHistory,
        });
        out.set(d, { bets: pnl.bets || countOfficialCardBets(multis), units: pnl.units });
      } catch {
        out.set(d, { bets: 0, units: 0 });
      }
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return out;
}

const DEFAULT_TABLES =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/backtest-17slate-tables.json";

async function main(): Promise<void> {
  const tablesPath = process.env.BACKTEST_TABLES_JSON ?? DEFAULT_TABLES;
  let t: Backtest17SlateTables;
  if (fs.existsSync(tablesPath)) {
    t = JSON.parse(fs.readFileSync(tablesPath, "utf8")) as Backtest17SlateTables;
    console.log(`loaded tables from ${tablesPath}`);
  } else {
    t = buildBacktest17SlateReport(dataRoot);
  }
  const r = t.report;
  const liveBySlate = await perSlateLiveOfficialPnl(t.slates);
  const resultsBy = resultsBySlate(t.slates);
  const sanity = parseModelSanityFromLog("/tmp/backtest-17slate.log");

  const playCols = REPORT_PLAYBOOK_IDS;

  const lines: string[] = [
    "---",
    'cursor:',
    '  subagentId: "bc-02867a5b-2071-5bb3-8618-1511b3c1ee24"',
    "---",
    "",
    "# Playbook 17-slate injury backfill report",
    "",
    `**Written:** ${new Date().toISOString()}`,
    "",
    `**Slates:** ${t.slates.join(", ")}`,
    "",
    "## (a) Per-slate PIT injury source / time / outs / tags",
    "",
    mdTable(
      [
        "Slate",
        "Source",
        "Snapshot time",
        "Out",
        ...playCols.map((p) => `${p}`),
        "Reports",
      ],
      t.playbookInjuryCoverage.map((c) => {
        const tags = c.taggedByPlay ?? {};
        return [
          c.slateDate,
          c.skipped ? "—" : (c.injurySnapshotSource ?? ""),
          c.skipped ? "" : (c.officialReportTime ?? c.injurySnapshotAt ?? ""),
          c.skipped ? "skip" : String(c.outCount ?? 0),
          ...playCols.map((p) => String(tags[p] ?? 0)),
          String(loadInjuryReportsForSlate(dataRoot, c.slateDate).length),
        ];
      })
    ),
    "",
    "## (b) Three arms — official bets / units / value ROI",
    "",
    mdTable(
      ["Arm", "Official bets", "Official units", "Value legs", "Value hit%", "Value ROI", "MAE"],
      [
        [
          "LIVE",
          String(r.live.officialBets),
          r.live.officialPnlUnits.toFixed(2),
          String(r.live.valueLegSample),
          fmtPct(r.live.valueLegHitRate),
          fmtRoi(r.live.valueLegRoi),
          r.live.maeOverall.toFixed(2),
        ],
        [
          "EXPERIMENTAL",
          String(r.experimental.officialBets),
          r.experimental.officialPnlUnits.toFixed(2),
          String(r.experimental.valueLegSample),
          fmtPct(r.experimental.valueLegHitRate),
          fmtRoi(r.experimental.valueLegRoi),
          r.experimental.maeOverall.toFixed(2),
        ],
        [
          "PLAYBOOK",
          String(r.playbook?.officialBets ?? 0),
          (r.playbook?.officialPnlUnits ?? 0).toFixed(2),
          String(r.playbook?.valueLegSample ?? 0),
          fmtPct(r.playbook?.valueLegHitRate ?? 0),
          fmtRoi(r.playbook?.valueLegRoi ?? 0),
          (r.playbook?.maeOverall ?? 0).toFixed(2),
        ],
      ]
    ),
    "",
    `**playbookCardAdmin:** false` + (t.playbookGate.reason ? ` — ${t.playbookGate.reason}` : ""),
    "",
    "## (c) By surface / type (value EV≥8% legs)",
    "",
    mdTable(
      ["Arm", "Slice", "Legs", "Hit%", "ROI"],
      [
        ...angleSurfaceRows(r.live.buckets, "LIVE"),
        ...angleSurfaceRows(r.experimental.buckets, "EXPERIMENTAL"),
        ...(r.playbook ? angleSurfaceRows(r.playbook.buckets, "PLAYBOOK") : []),
      ]
    ),
    "",
    "## (d) PLAYBOOK by rule (R1–R7)",
    "",
    mdTable(
      ["Play", "Legs", "Hit%", "Avg p", "ROI", "Δ vs baseline pp", "Note"],
      t.playbookPlays.map((p) => [
        `${p.play} ${PLAYBOOK_PLAY_LABELS[p.play]}`,
        String(p.legs),
        fmtPct(p.hitRate),
        fmtPct(p.avgP),
        fmtRoi(p.roi),
        p.roiDeltaPp.toFixed(1),
        p.legs < 30 ? "too small to judge" : "",
      ])
    ),
    "",
    "## (e) LIVE backtest vs results.json (overlapping slates)",
    "",
  ];

  const overlapSlates = [...new Set([...liveBySlate.keys(), ...resultsBy.keys()])]
    .filter((d) => resultsBy.has(d))
    .sort();

  const reconRows: string[][] = [];
  let liveTotal = 0;
  let resTotal = 0;
  for (const d of overlapSlates) {
    const live = liveBySlate.get(d) ?? { bets: 0, units: 0 };
    const res = resultsBy.get(d)!;
    liveTotal += live.units;
    resTotal += res.profit;
    reconRows.push([
      d,
      String(live.bets),
      live.units.toFixed(2),
      String(res.bets),
      res.staked.toFixed(2),
      res.profit.toFixed(2),
      (live.units - res.profit).toFixed(2),
    ]);
  }

  lines.push(
    mdTable(
      ["Slate", "BT bets", "BT LIVE units", "Res bets", "Res staked", "Res profit", "Δ units"],
      reconRows
    ),
    "",
    `Overlapping slates with settled results: **${overlapSlates.length}**. Sum LIVE backtest official units on overlap: **${liveTotal.toFixed(2)}** · results.json profit on overlap: **${resTotal.toFixed(2)}** · Δ **${(liveTotal - resTotal).toFixed(2)}** (backtest uses rebuilt historical card multis; results = published card settle).`,
    "",
    "## (f) Model sanity (per slate, from backtest log)",
    "",
    sanity.length
      ? sanity.map((s) => `- ${s}`).join("\n")
      : "_No model sanity lines in `/tmp/backtest-17slate.log` — re-run `npm run backtest:17slate`._",
    "",
    "## WHERE TO LOOK",
    "",
    "| What | Path |",
    "|------|------|",
    "| This report | `/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-17slate-injury-backfill-report.md` |",
    "| Backtest JSON | `/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/backtest-17slate-tables.json` |",
    "| Playbook tables | `/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-backtest-tables.json` |",
    "| Evidence on data branch | `public/data/evidence/backtest-2026-11-12-2026-11-29.json`, `public/data/evidence/backtest-latest.json` |",
    "| Injury archives | `public/data/history/<slate>/injury-reports/`, `roster-index.json` (data branch) |",
    "| UI | Results → Admin → Backtest view |",
    "| Backtest log | `/tmp/backtest-17slate.log` |",
    "| Commands | `npm run history:injuries`, `npm run backtest:17slate`, `npm run report:playbook-injuries` |",
  );

  fs.mkdirSync(path.dirname(STORE_REPORT), { recursive: true });
  fs.writeFileSync(STORE_REPORT, lines.join("\n"));
  console.log(`wrote ${STORE_REPORT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});