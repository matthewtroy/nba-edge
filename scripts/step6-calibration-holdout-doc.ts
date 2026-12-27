/**
 * Fit settled-leg calibration on slates before 2026-12-15 using the full pick-derived pool
 * (public/data picks + game-log-cache on origin/data). No Odds API. Does not write public/data on main.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  evaluateSettledCalibrationHoldout,
  formatCalibrationHoldoutTable,
} from "../lib/settled-leg-calibration-holdout.js";
import { loadSettledLegsForCalibration } from "../lib/settled-legs-load-calibration.js";
import { distinctSettledSlateDates } from "../lib/settled-leg-calibration.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d";

function main() {
  const { legs, slateDates, storedLegCount, holdoutExtensionCount } =
    loadSettledLegsForCalibration(ROOT);
  const preHoldout = legs.filter(
    (l) => l.slateDate < "2026-12-15" && l.result !== "void"
  );
  const fitSlates = distinctSettledSlateDates(preHoldout);
  const { holdoutFirst, fitFile, rows } = evaluateSettledCalibrationHoldout(legs);
  const table = formatCalibrationHoldoutTable(rows);
  const holdoutGroups = rows.filter((r) => r.split === "holdout");
  const doc = [
    "# Step 6 — settled-leg calibration holdout (full pick-derived pool)",
    "",
    `Stored settled-legs **${storedLegCount}** through 2026-12-12` +
      (holdoutExtensionCount
        ? ` · holdout extension **${holdoutExtensionCount}** (slates ≥ 2026-12-15) · **${legs.length}** total`
        : ` · **${legs.length}** total (no holdout slates on data branch)`) +
      `.`,
    "",
    `**Fit pool:** ${preHoldout.length} legs · **${fitSlates}** slate dates (all before ${holdoutFirst}).`,
    `**Holdout:** slates **${holdoutFirst}** and later.`,
    "",
    fitFile.disabledReason
      ? `**Calibration fit:** noop — ${fitFile.disabledReason}`
      : `**Calibration fit:** **${fitFile.cells.length}** cells · ${fitFile.legCount} legs in fit · publish \`calibration-latest.json\` on **data** branch only (run \`scripts/backfill-settled-legs.ts\` there).`,
    "",
    table,
    "",
    "### Holdout after cell calibration (not tuned on holdout)",
    "",
    ...holdoutGroups.map(
      (r) =>
        `- **${r.group}** n=${r.n} hit ${(r.hitRate * 100).toFixed(1)}% · model ${(r.meanModelP * 100).toFixed(1)}% (gap ${r.gapModelPp >= 0 ? "+" : ""}${r.gapModelPp.toFixed(1)} pp) · calibrated ${(r.meanCalibratedP * 100).toFixed(1)}% (gap ${r.gapCalibratedPp >= 0 ? "+" : ""}${r.gapCalibratedPp.toFixed(1)} pp)`
    ),
    "",
  ].join("\n");
  const internalDir = path.join(STORE, "internal");
  fs.mkdirSync(internalDir, { recursive: true });
  const outPath = path.join(internalDir, "step6-calibration-holdout-2026-12-27.md");
  fs.writeFileSync(outPath, doc);
  console.log(doc);
  console.log(`\nWrote ${outPath}`);
}

main();