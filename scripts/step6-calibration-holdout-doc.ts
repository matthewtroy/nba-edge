/**
 * Offline: fit settled-leg calibration on pre-holdout slates; report holdout hit rates.
 * Reads settled legs from origin/data only (no Odds API).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fromDataBranch } from "../lib/model-calibration-offline.js";
import { readSettledLegsJsonl } from "../lib/settled-legs-store.js";
import type { SettledLegRecord } from "../lib/settled-leg-record.js";
import {
  evaluateSettledCalibrationHoldout,
  formatCalibrationHoldoutTable,
} from "../lib/settled-leg-calibration-holdout.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d";

function readSettledFromDataBranch(): SettledLegRecord[] {
  const months = ["2026-11.jsonl", "2026-12.jsonl"];
  const out: SettledLegRecord[] = [];
  for (const m of months) {
    const raw = fromDataBranch(`public/data/settled-legs/${m}`);
    const tmp = path.join(ROOT, ".tmp-settled-" + m);
    fs.writeFileSync(tmp, raw);
    out.push(...readSettledLegsJsonl(tmp));
    fs.unlinkSync(tmp);
  }
  return out;
}

function main() {
  const legs = readSettledFromDataBranch();
  const { holdoutFirst, fitFile, rows } = evaluateSettledCalibrationHoldout(legs);
  const table = formatCalibrationHoldoutTable(rows);
  const doc = [
    "# Step 6 — settled-leg calibration holdout",
    "",
    `Holdout slates: **${holdoutFirst}** and later (fit on earlier only).`,
    "",
    `Fit pool: ${fitFile.legCount} legs · ${fitFile.slateDateCount ?? "?"} slate dates · cells ${fitFile.cells.length}${fitFile.disabledReason ? ` · **${fitFile.disabledReason}**` : ""}`,
    "",
    table,
    "",
    "Groups: `pts_angle` (points injury-angle legs), `reb_near_line` (rebounds at or below season line), `rung_2plus` (2+ rungs above line). Holdout **Gap (cal)** uses `applySettledLegCellCalibration` from the fit file — not tuned on holdout.",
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