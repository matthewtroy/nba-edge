#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBacktest17SlateReport } from "../lib/backtest-17slate-report.js";
import { bucketsToMarkdown, armSummaryLine } from "../lib/backtest-bucket-doc.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const STORE_DOC =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/playbook-backtest-analysis.md";
const STORE_JSON =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-backtest-tables.json";

function mdTable(headers: string[], rows: string[][]): string {
  const lines = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ];
  return lines.join("\n");
}

function main(): void {
  const t = buildBacktest17SlateReport(dataRoot);
  const r = t.report;
  const lines: string[] = [
    "# Playbook 17-slate backtest (PIT)",
    "",
    `**Written:** ${t.writtenAt}`,
    "",
    `**Slates (${t.slates.length}):** ${t.slates.join(", ")}`,
    "",
    "## Three arms",
    "",
    mdTable(
      ["Arm", "Official", "Value legs", "Hit%", "Value ROI", "All picks"],
      [
        [
          "LIVE",
          `${r.live.officialBets} bets · ${r.live.officialPnlUnits.toFixed(2)}u`,
          String(r.live.valueLegSample),
          `${(r.live.valueLegHitRate * 100).toFixed(1)}%`,
          `${(r.live.valueLegRoi * 100).toFixed(1)}%`,
          String(r.live.buckets.allPicks.legs),
        ],
        [
          "EXPERIMENTAL",
          `${r.experimental.officialBets} bets · ${r.experimental.officialPnlUnits.toFixed(2)}u`,
          String(r.experimental.valueLegSample),
          `${(r.experimental.valueLegHitRate * 100).toFixed(1)}%`,
          `${(r.experimental.valueLegRoi * 100).toFixed(1)}%`,
          String(r.experimental.buckets.allPicks.legs),
        ],
        [
          "PLAYBOOK",
          `${r.playbook?.officialBets ?? 0} bets · ${(r.playbook?.officialPnlUnits ?? 0).toFixed(2)}u`,
          String(r.playbook?.valueLegSample ?? 0),
          `${((r.playbook?.valueLegHitRate ?? 0) * 100).toFixed(1)}%`,
          `${((r.playbook?.valueLegRoi ?? 0) * 100).toFixed(1)}%`,
          String(r.playbook?.buckets.allPicks.legs ?? 0),
        ],
      ]
    ),
    "",
    `LIVE: ${armSummaryLine(r.live)}`,
    "",
    `EXPERIMENTAL: ${armSummaryLine(r.experimental)}`,
    "",
    `PLAYBOOK: ${r.playbook ? armSummaryLine(r.playbook) : "n/a"}`,
    "",
    `**playbookCardAdmin:** ${t.playbookGate.playbookCardAdmin}` +
      (t.playbookGate.reason ? ` — ${t.playbookGate.reason}` : ""),
    "",
    "## PLAYBOOK injury coverage (PIT)",
    "",
    mdTable(
      ["Slate", "Skipped", "Injury snapshot", "Out", "P1", "P2", "P3", "P4", "P5", "P6", "P7"],
      t.playbookInjuryCoverage.map((c) => {
        const tags = c.taggedByPlay ?? {};
        return [
          c.slateDate,
          c.skipped ? `yes — ${c.skipReason ?? ""}` : "no",
          c.skipped
            ? ""
            : `${c.injurySnapshotCommit?.slice(0, 8)} @ ${c.injurySnapshotAt ?? ""}`,
          c.skipped ? "" : String(c.outCount ?? 0),
          ...["P1", "P2", "P3", "P4", "P5", "P6", "P7"].map((p) => String(tags[p as keyof typeof tags] ?? 0)),
        ];
      })
    ),
    "",
    "## By play (P1–P7)",
    "",
    mdTable(
      ["Play", "Legs", "Hit%", "Avg p", "ROI", "Δ vs baseline pp", "Note"],
      t.playbookPlays.map((p) => [
        p.play,
        String(p.legs),
        `${(p.hitRate * 100).toFixed(1)}%`,
        `${(p.avgP * 100).toFixed(1)}%`,
        `${(p.roi * 100).toFixed(1)}%`,
        p.roiDeltaPp.toFixed(1),
        p.legs < 30 ? "too small to judge" : "",
      ])
    ),
    "",
    ...bucketsToMarkdown("PLAYBOOK buckets", r.playbook?.buckets ?? r.live.buckets),
    "## Baseline Δ fix",
    "",
    "Slice baselines use price-bucket market table weighted to each slice's price mix (tier / angle / value / all priced).",
    "",
    "## Conclusion",
    "",
    t.conclusion,
    "",
  ];
  fs.mkdirSync(path.dirname(STORE_DOC), { recursive: true });
  fs.mkdirSync(path.dirname(STORE_JSON), { recursive: true });
  fs.writeFileSync(STORE_DOC, lines.join("\n"));
  fs.writeFileSync(
    STORE_JSON,
    JSON.stringify(
      {
        writtenAt: t.writtenAt,
        slates: t.slates,
        arms: {
          live: r.live,
          experimental: r.experimental,
          playbook: r.playbook,
        },
        playbookPlays: t.playbookPlays,
        playbookInjuryCoverage: t.playbookInjuryCoverage,
        playbookGate: t.playbookGate,
        bucketCompare: t.bucketCompare,
        baselineBuckets: t.baselineBuckets,
        conclusion: t.conclusion,
      },
      null,
      2
    )
  );
  console.log(`wrote ${STORE_DOC}`);
  console.log(`wrote ${STORE_JSON}`);
}

main();