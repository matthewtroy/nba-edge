#!/usr/bin/env npx tsx
/**
 * 17-slate offline LIVE/EXP backtest report → Project store (no public/data commit).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBacktest17SlateReport } from "../lib/backtest-17slate-report.js";
import { bucketsToMarkdown, armSummaryLine } from "../lib/backtest-bucket-doc.js";
import type { Backtest17SlateTables } from "../lib/backtest-17slate-report.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const STORE_DOC =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/backtest-17slate-analysis.md";
const STORE_JSON =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/backtest-17slate-tables.json";

function mdTable(headers: string[], rows: string[][]): string {
  const lines = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ];
  return lines.join("\n");
}

function renderMarkdown(t: Backtest17SlateTables): string {
  const r = t.report;
  const lines: string[] = [
    "# 17-slate offline backtest (PIT)",
    "",
    `**Written:** ${t.writtenAt}`,
    "",
    `**Slates (${t.slates.length}):** ${t.slates.join(", ")}`,
    "",
    "## Why EXP value legs matched LIVE",
    "",
    t.whyExpValueEqLive,
    "",
    `Legs with |Δp|≥0.3pp: **${t.probDiff.differingLegs}** / ${t.probDiff.sample} repriced legs.`,
    "",
    "## Arm summary",
    "",
    mdTable(
      ["Arm", "Official", "Value legs", "Hit%", "Value ROI", "Unpriced excl"],
      [
        [
          "LIVE",
          `${r.live.officialBets} bets · ${r.live.officialPnlUnits.toFixed(2)}u`,
          String(r.live.valueLegSample),
          `${(r.live.valueLegHitRate * 100).toFixed(1)}%`,
          `${(r.live.valueLegRoi * 100).toFixed(1)}%`,
          String(r.live.unpricedExcluded),
        ],
        [
          "EXPERIMENTAL",
          `${r.experimental.officialBets} bets · ${r.experimental.officialPnlUnits.toFixed(2)}u`,
          String(r.experimental.valueLegSample),
          `${(r.experimental.valueLegHitRate * 100).toFixed(1)}%`,
          `${(r.experimental.valueLegRoi * 100).toFixed(1)}%`,
          String(r.experimental.unpricedExcluded),
        ],
      ]
    ),
    "",
    `LIVE detail: ${armSummaryLine(r.live)}`,
    "",
    `EXP detail: ${armSummaryLine(r.experimental)}`,
    "",
    `Decision: experimentalCard=${r.decision.experimentalCard}` +
      (r.decision.reason ? ` — ${r.decision.reason}` : "") +
      ` · armsDiffer=${r.decision.armsDiffer} · coverage ${((r.decision.oddsCoveragePct ?? 0) * 100).toFixed(0)}%`,
    "",
    ...bucketsToMarkdown("LIVE buckets", r.live.buckets),
    ...bucketsToMarkdown("EXPERIMENTAL buckets", r.experimental.buckets),
    "## Market baseline (price buckets)",
    "",
    mdTable(
      ["Bucket", "n", "Hit%", "ROI", "Med price"],
      t.baselineBuckets.map((b) => [
        b.bucket,
        String(b.legs),
        `${(b.hitRate * 100).toFixed(1)}%`,
        `${(b.roi * 100).toFixed(1)}%`,
        b.medianPrice.toFixed(2),
      ])
    ),
    "",
    "## Bucket vs baseline (model − market, pp)",
    "",
    "### Highlights (≥5pp, n≥100)",
    "",
    t.highlights.length
      ? mdTable(
          ["Dim", "Bucket", "n", "Model ROI", "Base ROI", "Δpp"],
          t.highlights.map((h) => [
            h.dimension,
            h.bucket,
            String(h.legs),
            `${(h.modelRoi * 100).toFixed(1)}%`,
            `${(h.baselineRoi * 100).toFixed(1)}%`,
            h.roiDeltaPp.toFixed(1),
          ])
        )
      : "_None_",
    "",
    "### LIVE price / market / tier / angle",
    "",
    mdTable(
      ["Dim", "Bucket", "n", "Model ROI", "Base ROI", "Δpp"],
      t.bucketCompare.LIVE.filter((h) => h.legs >= 20).slice(0, 40).map((h) => [
        h.dimension,
        h.bucket,
        String(h.legs),
        `${(h.modelRoi * 100).toFixed(1)}%`,
        `${(h.baselineRoi * 100).toFixed(1)}%`,
        h.roiDeltaPp.toFixed(1),
      ])
    ),
    "",
    "### EXPERIMENTAL price / market / tier / angle",
    "",
    mdTable(
      ["Dim", "Bucket", "n", "Model ROI", "Base ROI", "Δpp"],
      t.bucketCompare.EXPERIMENTAL.filter((h) => h.legs >= 20)
        .slice(0, 40)
        .map((h) => [
          h.dimension,
          h.bucket,
          String(h.legs),
          `${(h.modelRoi * 100).toFixed(1)}%`,
          `${(h.baselineRoi * 100).toFixed(1)}%`,
          h.roiDeltaPp.toFixed(1),
        ])
    ),
    "",
    "## Placebos",
    "",
    mdTable(
      ["Check", "Pass", "Detail"],
      (t.placebos.checks ?? []).map((c) => [c.id, c.pass ? "yes" : "no", c.detail])
    ),
    "",
    "## Walk-forward market anchor",
    "",
    `Train slates (settled history for w fit): ${t.anchor.trainSlates.join(", ")}`,
    "",
    `Eval slates: ${t.anchor.evalSlates.join(", ")}`,
    "",
    "### Fitted w by price bucket",
    "",
    mdTable(
      ["Price bucket", "w"],
      Object.entries(t.anchor.weights).map(([b, w]) => [b, w.toFixed(2)])
    ),
    "",
    "### Eval half — value legs",
    "",
    mdTable(
      ["Arm", "Legs", "Hit%", "ROI"],
      t.anchor.eval.map((row) => [
        row.arm,
        String(row.valueLegs),
        `${(row.hitRate * 100).toFixed(1)}%`,
        `${(row.roi * 100).toFixed(1)}%`,
      ])
    ),
    "",
    "## Conclusion",
    "",
    t.conclusion,
    "",
  ];
  return lines.join("\n");
}

async function main(): Promise<void> {
  const tables = buildBacktest17SlateReport(dataRoot);
  const md = renderMarkdown(tables);
  fs.mkdirSync(path.dirname(STORE_DOC), { recursive: true });
  fs.mkdirSync(path.dirname(STORE_JSON), { recursive: true });
  fs.writeFileSync(STORE_DOC, md);
  fs.writeFileSync(STORE_JSON, JSON.stringify(tables, null, 2));
  console.log(`wrote ${STORE_DOC}`);
  console.log(`wrote ${STORE_JSON}`);
  console.log(`slates=${tables.slates.length} probDiff=${tables.probDiff.differingLegs}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});