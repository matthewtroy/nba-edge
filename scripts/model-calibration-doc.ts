#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { MultiNotBuilt, PickLeg } from "../lib/types.js";
import {
  calibrationFromHistory,
  injuryBoostLines,
  meanMedianGrimes,
  spreadRatioTable,
} from "../lib/model-calibration-metrics.js";
import {
  calibrationBeforeAfter,
  fromDataBranch,
  runOfflineSlate,
  snapshotMultis,
  tierLegCounts,
} from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";

const DATE = "2026-11-30";
const STORE_DOC =
  process.env.CALIBRATION_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/model-calibration-main-play-2026-11-29.md";

function mdTable(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map((c) => String(c)).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function calRows(
  label: string,
  before: ReturnType<typeof calibrationFromHistory>,
  after: ReturnType<typeof calibrationFromHistory>
): string {
  return mdTable(
    ["Bucket", "Before n", "Before actual", "After n", "After actual", "Expected mid"],
    before.map((b, i) => {
      const a = after[i];
      return [
        b.range,
        b.count,
        b.count ? pct(b.actual) : "—",
        a?.count ?? 0,
        a?.count ? pct(a!.actual) : "—",
        pct(b.expected),
      ];
    })
  );
}

function multiTable(
  rows: Record<
    string,
    {
      legsDetail: string;
      combinedP: number | null;
      fair: number | null;
      shown: number | null;
      ev: number | null;
      cardTier: string;
      notBuiltReason?: string;
    }
  >
): string {
  const names: Record<string, string> = {
    mainPlay: "Main Play",
    boostSgm: "Best SGM",
    crossGameSgm: "Cross-Game SGM",
    doubleUp: "Double Up",
    q1Multi: "Q1 Multi",
  };
  const body: (string | number)[][] = [];
  for (const [type, label] of Object.entries(names)) {
    const r = rows[type];
    if (!r) continue;
    if (r.notBuiltReason && r.shown == null) {
      body.push([label, "not built", r.notBuiltReason.slice(0, 160), "—", "—", "—", "—"]);
      continue;
    }
    body.push([
      label,
      r.legsDetail,
      r.combinedP != null ? r.combinedP.toFixed(3) : "—",
      r.fair != null ? r.fair.toFixed(2) : "—",
      r.shown != null ? r.shown.toFixed(2) : "—",
      r.ev != null ? r.ev.toFixed(3) : "—",
      r.cardTier,
    ]);
  }
  return mdTable(["Card", "Legs", "Comb p", "Fair", "Shown $", "EV", "Card tier"], body);
}

function tierCountLine(counts: ReturnType<typeof tierLegCounts>): string {
  return `radiant ${counts.radiant} · diamond ${counts.diamond} · bronze ${counts.bronze} · none ${counts.none}`;
}

function main() {
  console.log("calibration doc: loading origin/data caches…");
  const cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;

  const spread = spreadRatioTable(cache);
  const spreadRows = Object.entries(spread).map(([m, r]) => [
    m,
    r.n,
    r.model.toFixed(3),
    r.observed.toFixed(3),
    r.ratio.toFixed(2),
  ]);

  const grimes = meanMedianGrimes(cache, "4397014");
  const nov30Picks = JSON.parse(
    fromDataBranch(`public/data/${DATE}/picks.json`)
  ) as PickLeg[];
  const nov30Multis = JSON.parse(fromDataBranch(`public/data/${DATE}/multis.json`)) as {
    bets: import("../lib/types.js").MultiBet[];
    notBuilt: MultiNotBuilt[];
  };

  const injuryLines = injuryBoostLines(nov30Picks);

  console.log("calibration doc: before/after calibration (offline repricing)…");
  const cal = calibrationBeforeAfter(cache);

  const beforePicks = nov30Picks;
  const beforeById = new Map(beforePicks.map((p) => [p.id, p]));
  const beforeSnap = snapshotMultis(
    nov30Multis.bets,
    nov30Multis.notBuilt ?? [],
    beforeById
  );

  console.log("calibration doc: 2026-11-30 offline model rebuild…");
  const { picks: afterPicks, multis: afterMultisRaw, slate } = runOfflineSlate(DATE, cache);
  const afterPayload = buildMultis(afterPicks, slate.length, 300, 0.08, [], undefined, slate);
  const afterMultis = afterPayload.bets.length ? afterPayload.bets : afterMultisRaw;
  const afterById = new Map(afterPicks.map((p) => [p.id, p]));
  const afterSnap = snapshotMultis(afterMultis, afterPayload.notBuilt, afterById);

  const lines: string[] = [
    "# Model calibration & Main Play — 30 Nov 2026",
    "",
    "## Diagnosis",
    "",
    "### 1a Spread vs observed (game-log-cache)",
    "",
    mdTable(["Market", "Players", "Model prior", "Observed width", "Obs/Model"], spreadRows),
    "",
    "Ratios >1 mean observed game-to-game variance is wider than the old fixed priors.",
    "",
    "### 1b Mean vs median (Grimes)",
    "",
    grimes
      ? `- **${grimes.player}** season mean ${grimes.meanPts.toFixed(1)} pts vs median ${grimes.medianPts.toFixed(1)} (Δ ${grimes.deltaMeanMedian.toFixed(1)}). Winsor+blend centre **${grimes.trimmedPts.toFixed(1)}** pts.`
      : "_Grimes not found in cache._",
    "",
    "### 1c Injury “X out → +N” on 30 Nov slate",
    "",
    mdTable(
      ["Player", "Leg", "L5 ticks", "Shows +N"],
      injuryLines.map((r) => [r.player, r.line, r.l5Without, r.boostInReason ? "yes" : "no"])
    ),
    "",
    "### 1d Calibration (results.json history legs)",
    "",
    "Cumulative graded singles with **published p** (before) vs **offline repriced p** on the same legs (after fixes). Source: `origin/data` `history.json` + per-slate rebuild with frozen bookie ladders.",
    "",
    calRows("All legs", cal.before, cal.after),
    "",
    "Injury-boosted pick ids (any slate with `out → +N` on published card) vs other:",
    "",
    mdTable(
      ["Bucket", "Inj boost before", "Inj boost after", "Other before", "Other after"],
      cal.before.map((b, i) => [
        b.range,
        cal.injuryBefore[i]?.count
          ? `${cal.injuryBefore[i]!.count} @ ${pct(cal.injuryBefore[i]!.actual)}`
          : "—",
        cal.injuryAfter[i]?.count
          ? `${cal.injuryAfter[i]!.count} @ ${pct(cal.injuryAfter[i]!.actual)}`
          : "—",
        cal.otherBefore[i]?.count
          ? `${cal.otherBefore[i]!.count} @ ${pct(cal.otherBefore[i]!.actual)}`
          : "—",
        cal.otherAfter[i]?.count
          ? `${cal.otherAfter[i]!.count} @ ${pct(cal.otherAfter[i]!.actual)}`
          : "—",
      ])
    ),
    "",
    "## Fixes shipped (main)",
    "",
    "- Per-player observed dispersion (shrink to market); leg p never narrower than observed.",
    "- 90th-pct winsor on rate window + existing season/L10/L5 blend; outlier games move centre <1.5 pts.",
    "- Injury with/without uses games outside rate window; ≥3/5 recent without → ~0 boost; +N lines dropped when baked in.",
    "- Model capped (admin tag) when model p > max(L10, market) + 25pp → anchor + 15pp.",
    "- Main Play target **$8–$20** shown bookie total; fallback Diamond+ **$5–$8**; relaxed $8–$20; Booster unchanged.",
    "",
    "## 4. Before / after — 30 Nov 2026 (offline)",
    "",
    "Frozen **before** = data branch `public/data/2026-11-30/{picks,multis}.json`. **After** = same slate/injuries/cache/odds ladder, `runModel` + `buildMultis` on current `main` (no odds API, no writes).",
    "",
    "### Before (published)",
    "",
    multiTable(beforeSnap),
    "",
    `Tier leg counts (published picks): ${tierCountLine(tierLegCounts(beforePicks))}`,
    "",
    "### After (repriced + rebuilt multis)",
    "",
    multiTable(afterSnap),
    "",
    `Tier leg counts (repriced picks): ${tierCountLine(tierLegCounts(afterPicks))}`,
    "",
    "## Headline",
    "",
    "Leg probabilities were systematically too tight vs game-to-game variance, inflating tiers; dispersion widening, winsorised centres, injury dedup, and probability caps address it while keeping supportive reason drivers. Main Play now targets $8–$20 with $5–$8 Diamond fallback.",
  ];

  fs.mkdirSync(path.dirname(STORE_DOC), { recursive: true });
  fs.writeFileSync(STORE_DOC, lines.join("\n"));
  console.log(`Wrote ${STORE_DOC}`);
}

main();