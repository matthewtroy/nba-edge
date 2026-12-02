/**
 * Compare 1 Dec published official vs offline rebuild (hit/units snapshot).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { runOfflineSlate } from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { enrichLegStrengthOnPicks } from "../lib/leg-strength.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";
import { officialStakeUnits } from "../lib/pricing-config.js";
import type { ResultsJson } from "../lib/results-types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-01";
const OUT = "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/settled-2026-12-01-vs-new-builders.md";

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const results = JSON.parse(
    execSync("git show origin/data:public/data/results.json", {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  ) as ResultsJson;

  const pub = results.official.bets.filter((b) => b.slateDate === DATE);
  const pubUnits = pub.reduce((s, b) => s + (b.profitUnits ?? 0), 0);
  const pubHits = pub.filter((b) => b.result === "won").length;
  const pubStake = pub.reduce((s, b) => s + (b.stakeUnits ?? 0), 0);

  const cache = JSON.parse(
    execSync("git show origin/data:public/data/game-log-cache.json", {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  ) as GameLogCacheFile;

  const { picks, slate, injuries, logsByPlayer } = runOfflineSlate(DATE, cache, {});
  const ctx = buildAngleFirstContext({ picks, injuries, logsByPlayer });
  enrichLegStrengthOnPicks({ picks, injuries, logsByPlayer, ctx, slateDate: DATE });
  const built = buildMultis(
    ensureSupportivePicks(picks),
    slate.length,
    300,
    0.08,
    [],
    logsByPlayer,
    slate,
    ctx
  );

  const graded = new Map(
    results.gradedLegs.filter((g) => g.slateDate === DATE).map((g) => [g.id, g])
  );

  let newHits = 0;
  let newLegs = 0;
  let newUnits = 0;
  for (const m of built.bets) {
    const stake = officialStakeUnits(m.type, m.bestBookieTotal ?? 0);
    let legOutcomes: ("win" | "loss" | "void" | "pending")[] = [];
    for (const id of m.legs) {
      const g = graded.get(id);
      if (!g) continue;
      newLegs += 1;
      legOutcomes.push(g.result);
      if (g.result === "win") newHits += 1;
    }
    if (!legOutcomes.length) continue;
    if (legOutcomes.includes("loss")) newUnits -= stake;
    else if (legOutcomes.every((r) => r === "win"))
      newUnits += stake * ((m.bestBookieTotal ?? 1) - 1);
  }

  const md = [
    `# Settled 2026-12-01 — published vs new builders`,
    "",
    "| Source | Bets/legs | Hit rate | Units |",
    "|---|---:|---:|---:|",
    `| Published official (${pub.length} multis) | ${pub.length} bets · ${pubStake.toFixed(1)}u staked | ${pub.length ? ((pubHits / pub.length) * 100).toFixed(0) : 0}% bet win | ${pubUnits.toFixed(2)} |`,
    `| New builder replay (graded legs) | ${built.bets.length} multis · ${newLegs} graded legs | ${newLegs ? ((newHits / newLegs) * 100).toFixed(1) : 0}% leg hit | ${newUnits.toFixed(2)} |`,
    "",
    "### New builder card types",
    ...built.bets.map(
      (m) =>
        `- **${m.type}** @ ${m.bestBookie ?? "?"} $${(m.bestBookieTotal ?? 0).toFixed(2)} (${m.legs.length} legs)`
    ),
    "",
    "### Not built",
    ...built.notBuilt.map((n) => `- ${n.type}: ${n.reason.slice(0, 120)}`),
  ].join("\n");

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, md);
  console.log(md);
}

main();