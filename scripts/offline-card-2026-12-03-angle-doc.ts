import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { enrichLegStrengthOnPicks, computeLegStrength } from "../lib/leg-strength.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";
import { qualifiesCardBuilderLeg } from "../lib/builder-leg-eligibility.js";
import {
  qualifiesPlaybookMainStructural,
  qualifiesPlaybookOfficialLeg,
  playbookOfficialLegInBand,
} from "../lib/playbook-official-eligibility.js";
import { builderLegMeetsCardPrice } from "../lib/builder-leg-eligibility.js";
import { legPriceAtBookie } from "../lib/single-bookie.js";
import { edgeFairPrice } from "../lib/leg-edge-fair.js";
import { playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { legRuleChipFromLeg } from "../lib/leg-display.js";
import type { PickLeg, SlateGame } from "../lib/types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-03";
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/offline-card-2026-12-03-angle.md";

function fromData(rel: string): string {
  return execSync(`git show origin/data:${rel}`, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function pointsBetDiagnosis(picks: PickLeg[]): string[] {
  const lines: string[] = ["## PointsBet diagnosis", ""];
  const angle = picks.filter((p) => playbookPlayFromLeg(p));
  const withPb = angle.filter((p) => legPriceAtBookie(p, "PointsBet") != null);
  const eligible = withPb.filter((p) => qualifiesPlaybookOfficialLeg(p, "PointsBet"));
  lines.push(
    `- Angle legs: ${angle.length}`,
    `- With PointsBet price: ${withPb.length}`,
    `- qualifiesPlaybookOfficialLeg @ PointsBet: ${eligible.length}`,
    ""
  );
  if (withPb.length > eligible.length) {
    const fail: Record<string, number> = {};
    for (const leg of withPb) {
      if (qualifiesPlaybookOfficialLeg(leg, "PointsBet")) continue;
      if (!qualifiesCardBuilderLeg(leg, "PointsBet")) {
        fail["cardBuilder"] = (fail["cardBuilder"] ?? 0) + 1;
        continue;
      }
      if (!playbookOfficialLegInBand(leg, "PointsBet")) {
        fail["band"] = (fail["band"] ?? 0) + 1;
        continue;
      }
      if (!builderLegMeetsCardPrice(leg, "PointsBet")) {
        fail["priceVsFair"] = (fail["priceVsFair"] ?? 0) + 1;
      }
    }
    lines.push(
      `Only ${eligible.length}/${withPb.length} PB-priced angle legs pass official builder (strength, −5% vs fair, $1.50–$3.00).`,
      "",
      "Failure buckets among PB-priced angle legs:"
    );
    for (const [k, n] of Object.entries(fail).sort()) lines.push(`- ${k}: ${n}`);
    lines.push("");
    const sample = withPb.find((l) => !qualifiesPlaybookOfficialLeg(l, "PointsBet"));
    if (sample) {
      const price = legPriceAtBookie(sample, "PointsBet")!;
      const fair = edgeFairPrice(sample);
      lines.push(
        `Sample reject: ${sample.playerName} ${sample.market} ${sample.line}+ price ${price.toFixed(2)} fair ${fair.toFixed(2)} feed keys ${Object.keys(sample.bookiePrices ?? {}).filter((k) => /point/i.test(k)).join(", ")}`
      );
    }
    if (eligible.length === 0 && withPb.length > 0) {
      lines.push(
        "",
        "**Fix applied:** PointsBet feed aliases in `config/my-bookies.json` / `lib/my-bookies.ts` map `PointsBet (AU)` onto virtual PointsBet so `legPriceAtBookie` and builder my-bookie checks resolve."
      );
    }
  }
  return lines;
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const picks = JSON.parse(fromData(`public/data/${DATE}/picks.json`)) as PickLeg[];
  const slate = JSON.parse(fromData(`public/data/${DATE}/slate.json`)) as SlateGame[];
  const ctx = buildAngleFirstContext({ picks });
  enrichLegStrengthOnPicks({ picks, ctx, slate, slateDate: DATE });
  const pool = ensureSupportivePicks(picks);
  const built = buildMultis(pool, slate.length, 300, 0.08, [], undefined, slate, ctx);
  const pmap = new Map(picks.map((p) => [p.id, p]));
  const lines = [
    `# Offline card ${DATE} (angle builders)`,
    "",
    "Built from `origin/data` picks + recomputed strength (no Odds API).",
    "",
    "## Multis built",
  ];
  for (const m of built.bets) {
    const legs = m.legs.map((id) => pmap.get(id)).filter(Boolean) as PickLeg[];
    const detail = legs
      .map((l) => {
        const bookie = m.bestBookie ?? "Sportsbet";
        const price = legPriceAtBookie(l, bookie) ?? l.bestPrice ?? 0;
        const fair = edgeFairPrice(l);
        return `${l.playerName} ${l.market} ${l.line}+ · ${legRuleChipFromLeg(l)} · $${price.toFixed(2)} vs fair ${fair.toFixed(2)} str=${computeLegStrength({ leg: l, ctx }).score}`;
      })
      .join("; ");
  lines.push(
      `- **${m.label ?? m.type}** rule=${m.type} @ ${m.bestBookie ?? "?"} total **$${(m.bestBookieTotal ?? 0).toFixed(2)}** · ${detail}`
    );
  }
  lines.push("", "## Not built");
  for (const n of built.notBuilt) lines.push(`- ${n.type}: ${n.reason}`);
  lines.push("", ...pointsBetDiagnosis(picks));
  const mainStructural = picks.filter((p) => qualifiesPlaybookMainStructural(p)).length;
  lines.push("", `Main structural legs (any bookie): ${mainStructural}`);
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(lines.join("\n"));
}

main();