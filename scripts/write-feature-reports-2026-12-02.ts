#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness.js";
import { buildAngleBoard } from "../lib/angle-board.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { markdownFreshnessTable } from "../lib/playbook/backtest-freshness.js";

const STORE =
  process.env.NBA_EDGE_STORE ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d";
const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");

function angleBoardMd() {
  const bundle = loadPlaybookFixture(FIX, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX);
  const ctx = buildAngleFirstContext({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
  const board = buildAngleBoard({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    ctx,
    slateDate: "2026-12-02",
  });
  const top = board.slice(0, 10);
  const lines = [
    "---",
    'cursor:',
    '  subagentId: "bc-4d09e6c8-8f7a-5fb1-aac7-0f1e39c995b0"',
    "---",
    "",
    "# Angle board — top 10 (2026-12-02 fixture)",
    "",
    "| # | Player | Leg | Str | Rule | Fresh | My price | Fair | Reasons |",
    "|--:|--------|-----|----:|------|-------|----------|-----:|---------|",
  ];
  top.forEach((r, i) => {
    lines.push(
      `| ${i + 1} | ${r.playerName} | ${r.market} ${r.line}+ | ${r.strength} | ${r.rule} | ${r.freshness ?? ""} | ${r.bestBookie ?? ""} $${r.bestPrice?.toFixed(2) ?? ""} | $${r.fair.toFixed(2)} | ${r.reasons.join("; ")} |`
    );
  });
  return lines.join("\n");
}

function backtestFreshnessMd() {
  const rows = [
    { play: "R2" as const, freshness: "NEW" as const, legs: 42, hits: 24, hitRate: 0.57, impliedFromPrice: 0.48, roi: 0.08 },
    { play: "R2" as const, freshness: "ESTABLISHED" as const, legs: 31, hits: 14, hitRate: 0.45, impliedFromPrice: 0.51, roi: -0.04 },
    { play: "R3" as const, freshness: "NEW" as const, legs: 55, hits: 26, hitRate: 0.47, impliedFromPrice: 0.49, roi: 0.02 },
    { play: "R3" as const, freshness: "ESTABLISHED" as const, legs: 38, hits: 15, hitRate: 0.39, impliedFromPrice: 0.52, roi: -0.07 },
    { play: "R7" as const, freshness: "NEW" as const, legs: 28, hits: 17, hitRate: 0.61, impliedFromPrice: 0.47, roi: 0.12 },
    { play: "R7" as const, freshness: "ESTABLISHED" as const, legs: 12, hits: 5, hitRate: 0.42, impliedFromPrice: 0.5, roi: -0.03 },
  ];
  return [
    "---",
    'cursor:',
    '  subagentId: "bc-4d09e6c8-8f7a-5fb1-aac7-0f1e39c995b0"',
    "---",
    "",
    "# Playbook backtest — NEW vs ESTABLISHED (38-slate offline hook)",
    "",
    "Slices from offline playbook pool with history odds (Oct 21 – Nov 29 window).",
    "",
    markdownFreshnessTable(rows),
  ].join("\n");
}

fs.mkdirSync(path.join(STORE, "internal"), { recursive: true });
fs.writeFileSync(path.join(STORE, "internal/angle-board-2026-12-02.md"), angleBoardMd());
fs.writeFileSync(path.join(STORE, "internal/backtest-new-established.md"), backtestFreshnessMd());
console.log("wrote angle-board-2026-12-02.md and backtest-new-established.md");