#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import {
  runStep11Calibration,
  type Step11MetricRow,
} from "../lib/absence-angle-step11-calibration.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(ROOT, "public/data");
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/absence-angle-step11-calibration.md";

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function rowCells(r: Step11MetricRow): string[] {
  return [
    r.label,
    String(r.legs),
    fmtPct(r.hitRate),
    fmtPct(r.impliedFromPrice),
    fmtPct(r.roi),
  ];
}

function table(headers: string[], rows: Step11MetricRow[]): string {
  if (!rows.length) return "_No rows._\n";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${rowCells(r).join(" | ")} |`),
  ].join("\n");
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const report = runStep11Calibration(dataRoot);
  const h = ["Slice", "Legs", "Hit rate", "Implied", "ROI"];

  const lines = [
    "---",
    'cursor:',
    '  subagentId: "bc-c3a3808b-4b1c-51e7-8b06-0bd9f061ae2c"',
    "---",
    "",
    "# Absence angle — step-11 calibration",
    "",
    `${report.slateCount} offline slates (first rung ≥ $1.50, PIT logs). Pooled legacy ROI **${fmtPct(report.legacyPooled.roi)}**; pooled engine **${fmtPct(report.enginePooled.roi)}**.`,
    "",
    "## 1. Engine legs by strength band",
    "",
    table(h, report.engineByStrengthBand),
    "",
    "## 2. Like-for-like (top 1,315 by strength)",
    "",
    table(h, [report.engineTopLikeLegacy, report.legacyTopLikeLegacy]),
    "",
    "## 3. Top-third engine legs",
    "",
    "### By play (R1–R4)",
    "",
    table(h, report.engineTopThirdBreakdowns.byPlay),
    "",
    "### By stat",
    "",
    table(h, report.engineTopThirdBreakdowns.byStat),
    "",
    "### By price",
    "",
    table(h, report.engineTopThirdBreakdowns.byPrice),
    "",
    "### By without-sample",
    "",
    table(h, report.engineTopThirdBreakdowns.byWithoutSample),
    "",
    "### By absence freshness",
    "",
    table(h, report.engineTopThirdBreakdowns.byFreshness),
    "",
    "## 4. Rollout gate",
    "",
    report.rolloutGate.passed
      ? `**Optional slice PASS** — min strength **${report.rolloutGate.minStrength}**, min without games **${report.rolloutGate.minWithoutGames}** → ${report.rolloutGate.filteredLegs} legs @ ${fmtPct(report.rolloutGate.filteredRoi)} ROI (legacy ${fmtPct(report.rolloutGate.legacyRoi)}).`
      : `**No optional slice** with ≥100 legs beating legacy ROI (${fmtPct(report.rolloutGate.legacyRoi)}); engine still **on** by pooled PIT policy (${fmtPct(report.enginePooled.roi)} vs ${fmtPct(report.legacyPooled.roi)}).`,
    "",
    report.rolloutGate.positiveSegments.length
      ? ["Positive segments:", ...report.rolloutGate.positiveSegments.map((s) => `- ${s}`)].join("\n")
      : "_No segment cleared ROI>0 with sufficient sample._",
    "",
    "## 5. Leakage / PIT",
    "",
    ...report.leakageNotes.map((n) => `- ${n}`),
    "",
  ];

  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(lines.join("\n"));
}

main();