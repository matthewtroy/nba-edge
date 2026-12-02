import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { enrichLegStrengthOnPicks, computeLegStrength } from "../lib/leg-strength.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";
import type { PickLeg, SlateGame } from "../lib/types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-03";
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/offline-card-2026-12-03.md";

function fromData(rel: string): string {
  return execSync(`git show origin/data:${rel}`, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const picks = JSON.parse(fromData(`public/data/${DATE}/picks.json`)) as PickLeg[];
  const slate = JSON.parse(fromData(`public/data/${DATE}/slate.json`)) as SlateGame[];
  const ctx = buildAngleFirstContext({ picks });
  enrichLegStrengthOnPicks({ picks, ctx, slateDate: DATE });
  const built = buildMultis(ensureSupportivePicks(picks), slate.length, 300, 0.08, [], undefined, slate, ctx);
  const pmap = new Map(picks.map((p) => [p.id, p]));
  const lines = [
    `# Offline card ${DATE}`,
    "",
    "Built from `origin/data` picks + recomputed strength (no Odds API).",
    "",
    "## Multis",
  ];
  for (const m of built.bets) {
    const legs = m.legs.map((id) => pmap.get(id)).filter(Boolean) as PickLeg[];
    lines.push(
      `- **${m.type}** @ ${m.bestBookie ?? "?"} $${(m.bestBookieTotal ?? 0).toFixed(2)} · ${legs
        .map(
          (l) =>
            `${l.playerName} ${l.market} ${l.line}+ @ ${(l.bestPrice ?? 0).toFixed(2)} str=${computeLegStrength({ leg: l, ctx }).score}`
        )
        .join("; ")}`
    );
  }
  lines.push("", "## Not built");
  for (const n of built.notBuilt) lines.push(`- ${n.type}: ${n.reason.slice(0, 160)}`);
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(lines.join("\n"));
}

main();