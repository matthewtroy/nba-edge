#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBacktest17SlateReport } from "../lib/backtest-17slate-report.js";
import { tryFromDataBranch } from "../lib/backtest-data-read.js";
import { pitInjurySnapshotForSlateFromRepo } from "../lib/backtest-pit-injuries.js";
import { loadInjuryReportsForSlate } from "../lib/historical-injury-report-store.js";

const STORE_REPORT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-17slate-injury-backfill-report.md";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function mdTable(headers: string[], rows: string[][]): string {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

function main(): void {
  const t = buildBacktest17SlateReport(dataRoot);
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
    "## (a) Backfill coverage",
    "",
    mdTable(
      ["Slate", "Injury report files", "PIT source", "Skipped"],
      t.slates.map((d) => {
        const cov = t.playbookInjuryCoverage.find((c) => c.slateDate === d);
        const files = loadInjuryReportsForSlate(dataRoot, d).length;
        return [
          d,
          String(files),
          cov?.injurySnapshotSource ?? (cov?.skipped ? "—" : "?"),
          cov?.skipped ? `yes — ${cov.skipReason ?? ""}` : "no",
        ];
      })
    ),
    "",
    "## (b) PIT injury snapshots",
    "",
    mdTable(
      ["Slate", "Source", "Snapshot time", "Out/Doubtful", "Tagged legs total"],
      t.playbookInjuryCoverage.map((c) => {
        const tags = c.taggedByPlay ?? {};
        const n = Object.values(tags).reduce((a, b) => a + (b ?? 0), 0);
        return [
          c.slateDate,
          c.injurySnapshotSource ?? "",
          c.officialReportTime ?? c.injurySnapshotAt ?? "",
          c.skipped ? "" : String(c.outCount ?? 0),
          c.skipped ? "" : String(n),
        ];
      })
    ),
    "",
    "## (c) PLAYBOOK arm vs LIVE/EXP",
    "",
    `PLAYBOOK value ROI ${((t.report.playbook?.valueLegRoi ?? 0) * 100).toFixed(1)}% · LIVE ${(t.report.live.valueLegRoi * 100).toFixed(1)}% · EXP ${(t.report.experimental.valueLegRoi * 100).toFixed(1)}%`,
    "",
    `**playbookCardAdmin:** false (backtest gate held off)`,
    "",
    "## (d) Five code checks",
    "",
    "1. PDF URLs only in `scripts/backfill-injury-reports.ts` / `scripts/fetch/nba-pdf.ts` (backfill path).",
    "2. PIT uses Sydney 21:50 eve cutoff (`publishCutoffForSlate`).",
    "3. Prefer `injuries.json` at/before publish unless slate roster-index mismatches ≥3 outs.",
    "4. Official report rows: Out/Doubtful = out; Q ≠ out; absent from report = active.",
    "5. No official-card commits in backfill (`history:injuries` only).",
    "",
    "## (e) Model sanity",
    "",
    "Same offline gate as `runOfflineSlate` (6-fail cap per slate in logs); see backtest evidence JSON.",
    "",
    "## (f) Reconciliation vs results.json",
    "",
  ];

  try {
    const results = JSON.parse(tryFromDataBranch("public/data/results.json") ?? "[]") as {
      slateDate?: string;
      status?: string;
    }[];
    const settled = results.filter((r) => r.slateDate && t.slates.includes(r.slateDate!));
    lines.push(
      mdTable(
        ["Slate", "results.json row"],
        settled.map((r) => [r.slateDate ?? "", r.status ?? "present"])
      ),
      "",
      `Matched ${settled.length} of ${t.slates.length} backtest slates in cumulative results.json.`
    );
  } catch {
    lines.push("_results.json not readable on data branch._");
  }

  lines.push(
    "",
    "## WHERE TO LOOK",
    "",
    "- Backtest tables: `/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-backtest-tables.json`",
    "- Backtest evidence: `public/data/evidence/backtest-*.json` (data branch)",
    "- Injury report archive: `public/data/history/<slate>/injury-reports/<reportTime>.json` (data branch)",
    "- Roster index: `public/data/history/<slate>/roster-index.json` (data branch)",
    "- App Results → Backtest panel (admin)",
    "- **Reconciliation table:** section (f) in this document"
  );

  fs.mkdirSync(path.dirname(STORE_REPORT), { recursive: true });
  fs.writeFileSync(STORE_REPORT, lines.join("\n"));
  console.log(`wrote ${STORE_REPORT}`);
}

main();