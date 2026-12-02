/**
 * Offline strength calibration for display tiers + builder reports (no Odds API).
 * Usage: npx tsx scripts/builder-tier-calibrate-doc.ts
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { runOfflineSlate, tierLegCounts } from "../lib/model-calibration-offline.js";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { enrichLegStrengthOnPicks, computeLegStrength } from "../lib/leg-strength.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { buildMultis } from "../lib/multis.js";
import { classifyLegTier, LEG_TIER_STRENGTH_THRESHOLDS } from "../lib/leg-tier.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATES = ["2026-12-01", "2026-12-02", "2026-12-03"];

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx]!;
}

function loadCache(date: string): GameLogCacheFile | null {
  const rel = `public/data/game-log-cache.json`;
  try {
    const raw = execSync(`git show origin/data:${rel}`, {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 96 * 1024 * 1024,
    });
    return JSON.parse(raw) as GameLogCacheFile;
  } catch {
    const local = path.join(ROOT, rel);
    if (fs.existsSync(local)) return JSON.parse(fs.readFileSync(local, "utf8"));
    return null;
  }
}

function strengthStats(scores: number[]) {
  const s = [...scores].sort((a, b) => a - b);
  return {
    n: s.length,
    p50: percentile(s, 50),
    p75: percentile(s, 75),
    p90: percentile(s, 90),
    max: s[s.length - 1] ?? 0,
  };
}

async function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const cache = loadCache(DATES[0]!);
  if (!cache) throw new Error("game-log-cache missing");

  const allScores: number[] = [];
  const bySlate: string[] = [];
  let offlineDec3 = "";

  for (const date of DATES) {
    const { picks, slate, injuries, logsByPlayer } = runOfflineSlate(date, cache, {});
    const ctx = buildAngleFirstContext({ picks, injuries, logsByPlayer });
    enrichLegStrengthOnPicks({ picks, injuries, logsByPlayer, ctx, slateDate: date });
    const strengths = picks
      .map((l) => computeLegStrength({ leg: l, injuries, logsByPlayer, ctx }).score)
      .filter((x) => x > 0);
    allScores.push(...strengths);
    const tiers = tierLegCounts(picks);
    const stats = strengthStats(strengths);
    bySlate.push(
      `### ${date}\n` +
        `- Strength n=${stats.n} p50=${stats.p50} p75=${stats.p75} p90=${stats.p90} max=${stats.max}\n` +
        `- Display tiers: radiant ${tiers.radiant} · diamond ${tiers.diamond} · bronze ${tiers.bronze} · none ${tiers.none}`
    );

    if (date === "2026-12-03") {
      const pool = ensureSupportivePicks(picks);
      const built = buildMultis(pool, slate.length, 300, 0.08, [], logsByPlayer, slate, ctx);
      const lines: string[] = [
        `# Offline card 2026-12-03`,
        "",
        "## Multis",
      ];
      for (const m of built.bets) {
        const legs = m.legs
          .map((id) => picks.find((p) => p.id === id))
          .filter(Boolean);
        lines.push(
          `- **${m.type}** @ ${m.bestBookie ?? m.buildBookie} $${(m.bestBookieTotal ?? 0).toFixed(2)} · legs: ${legs.map((l) => `${l!.playerName} ${l!.market} ${l!.line}+ @ ${(l!.bestPrice ?? 0).toFixed(2)} str=${computeLegStrength({ leg: l!, ctx }).score}`).join("; ")}`
        );
      }
      lines.push("", "## Not built");
      for (const n of built.notBuilt) {
        lines.push(`- ${n.type}: ${n.reason}`);
      }
      offlineDec3 = lines.join("\n");
    }
  }

  const pooled = strengthStats(allScores);
  const t = LEG_TIER_STRENGTH_THRESHOLDS;
  const calib = [
    "# Tier calibration 2026-12-01 – 03",
    "",
    "## Pooled strength (recomputed, no stale stamp)",
    `- p50=${pooled.p50} p75=${pooled.p75} p90=${pooled.p90} max=${pooled.max} (n=${pooled.n})`,
    "",
    "## Final display thresholds (in lib/leg-tier.ts)",
    `- bronzeMinStrength: ${t.bronzeMinStrength}`,
    `- diamondMinStrength: ${t.diamondMinStrength}`,
    `- radiantMinStrength: ${t.radiantMinStrength}`,
    `- cardMinPriceVsFair: ${t.cardMinPriceVsFair}`,
    "",
    "## Per slate",
    ...bySlate,
  ].join("\n");

  console.log(calib);
  console.log("\n---\n");
  console.log(offlineDec3);

  const store = "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal";
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, "tier-calibration-2026-12-01-03.md"), calib);
  fs.writeFileSync(path.join(store, "offline-card-2026-12-03.md"), offlineDec3 || "(no 3 Dec build)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});