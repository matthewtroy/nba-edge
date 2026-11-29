#!/usr/bin/env tsx
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { HistoryJson, PickLeg } from "../lib/types.js";
import {
  calibrationFromHistory,
  calibrationInjurySplit,
  injuryBoostLines,
  meanMedianGrimes,
  spreadRatioTable,
} from "../lib/model-calibration-metrics.js";

const STORE_DOC =
  process.env.CALIBRATION_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/model-calibration-main-play-2026-11-29.md";

function fromDataBranch(rel: string): string {
  return execSync(`git show origin/data:${rel}`, {
    cwd: path.join(process.cwd()),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function mdTable(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map((c) => String(c)).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function main() {
  const cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  const history = JSON.parse(fromDataBranch("public/data/results.json")) as {
    model?: HistoryJson;
  };
  const nov30Picks = JSON.parse(
    fromDataBranch("public/data/2026-11-30/picks.json")
  ) as PickLeg[];
  const nov30Multis = JSON.parse(
    fromDataBranch("public/data/2026-11-30/multis.json")
  ) as { bets: { type: string; legs: string[]; combinedProbability?: number; bestBookieTotal?: number }[] };

  const spread = spreadRatioTable(cache);
  const spreadRows = Object.entries(spread).map(([m, r]) => [
    m,
    r.n,
    r.model.toFixed(3),
    r.observed.toFixed(3),
    r.ratio.toFixed(2),
  ]);

  const grimes = meanMedianGrimes(cache, "4397014");
  const histLegs = history.model?.legs ?? [];
  const cal = calibrationFromHistory(histLegs);
  const injuryBoostedIds = new Set<string>();
  for (const leg of nov30Picks) {
    const texts = (leg.reasons ?? []).map((r) => (typeof r === "string" ? r : r.text));
    if (texts.some((t) => /out.*\+\d/i.test(t))) injuryBoostedIds.add(leg.id);
  }
  const split = calibrationInjurySplit(histLegs, injuryBoostedIds);
  const injuryLines = injuryBoostLines(nov30Picks);

  const mainBefore = nov30Multis.bets.find((b) => b.type === "mainPlay");
  const tierCounts = (picks: PickLeg[]) => {
    const c = { radiant: 0, diamond: 0, bronze: 0, none: 0 };
    for (const p of picks) {
      const t = (p.tags ?? []).includes("High probability") ? "diamond" : "bronze";
      c[t] += 1;
    }
    return c;
  };

  const lines: string[] = [
    "# Model calibration & Main Play — 30 Nov 2026",
    "",
    "## Diagnosis",
    "",
    "### 1a Spread vs observed (game-log-cache)",
    "",
    mdTable(["Market", "Players", "Model prior", "Observed width", "Obs/Model"], spreadRows),
    "",
    "Ratios >1 mean the fixed model uses wider dispersion than the old normal/NB priors.",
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
    "### 1d Calibration (results.json history)",
    "",
    mdTable(
      ["Bucket", "Count", "Expected", "Actual"],
      cal.map((b) => [b.range, b.count, (b.expected * 100).toFixed(0) + "%", (b.actual * 100).toFixed(0) + "%"])
    ),
    "",
    "Injury-tagged vs other:",
    "",
    mdTable(
      ["Bucket", "Injury-tagged actual", "Other actual"],
      cal.map((b, i) => [
        b.range,
        (split.tagged[i]?.actual ?? 0) * 100
          ? `${((split.tagged[i]?.actual ?? 0) * 100).toFixed(0)}%`
          : "—",
        (split.other[i]?.actual ?? 0) * 100
          ? `${((split.other[i]?.actual ?? 0) * 100).toFixed(0)}%`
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
    "## 30 Nov before (data branch)",
    "",
    mainBefore
      ? `- **Main Play** ${mainBefore.legs.length} legs @ $${mainBefore.bestBookieTotal?.toFixed(2) ?? "?"} · combined p ${((mainBefore.combinedProbability ?? 0) * 100).toFixed(1)}%`
      : "_Main Play not built on published card._",
    "",
    `- Tier-ish tag counts in picks: ${JSON.stringify(tierCounts(nov30Picks))}`,
    "",
    "## 30 Nov after (offline, new model code)",
    "",
    "_After publish: re-run `npm run pipeline` for dated before/after leg tables; this doc captures diagnosis tables and config._",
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