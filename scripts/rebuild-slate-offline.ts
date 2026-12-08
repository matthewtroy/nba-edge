/**
 * Offline slate rebuild (data branch inputs, no Odds API). Usage:
 *   npx tsx scripts/rebuild-slate-offline.ts 2026-12-09
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";
import { fromDataBranch, runOfflineSlate } from "../lib/model-calibration-offline.js";
import { runPrePublishAudit } from "../lib/pre-publish-audit.js";
import type { MetaJson, MultiNotBuilt } from "../lib/types.js";
import { buildPitLogsMap } from "../lib/point-in-time-audit.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const date = process.argv[2];
if (!date) {
  console.error("usage: rebuild-slate-offline.ts <yyyy-mm-dd>");
  process.exit(1);
}

const cachePath = process.env.GAME_LOG_CACHE ?? "/tmp/game-log-cache.json";
if (!fs.existsSync(cachePath)) {
  console.error(`missing cache at ${cachePath}`);
  process.exit(1);
}
const cache = JSON.parse(readFileSync(cachePath, "utf8"));

const slate = JSON.parse(fromDataBranch(`public/data/${date}/slate.json`));
const injuries = JSON.parse(fromDataBranch(`public/data/${date}/injuries.json`));
let meta: MetaJson = JSON.parse(fromDataBranch(`public/data/${date}/meta.json`));

const { picks, multisPayload } = runOfflineSlate(date, cache, { injuries });
const multiResult = multisPayload;

const logsByPlayer = buildPitLogsMap(
  new Map(
    Object.entries(cache).map(([id, row]) => [id, (row as { logs?: unknown }).logs ?? []])
  ) as never,
  date,
  new Set(slate.map((g: { id: string }) => g.id))
);

meta = {
  ...meta,
  lastUpdated: new Date().toISOString(),
  slateSize: slate.length,
  smallSlate: slate.length <= 4,
};

const outDir = path.join(ROOT, "public/data", date);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "picks.json"), JSON.stringify(picks, null, 2));
fs.writeFileSync(
  path.join(outDir, "multis.json"),
  JSON.stringify(
    { bets: multiResult.bets, notBuilt: multiResult.notBuilt },
    null,
    2
  )
);

const audit = runPrePublishAudit({
  now: new Date(),
  slateDate: date,
  slate,
  picks,
  multis: multiResult.bets,
  notBuilt: multiResult.notBuilt as MultiNotBuilt[],
  injuries,
  meta,
  publishTick: true,
  oddsPulledAt: meta.oddsLastPulled,
  logsByPlayer,
});
fs.writeFileSync(path.join(outDir, "pre-publish-audit.json"), JSON.stringify(audit, null, 2));
fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify(meta, null, 2));

console.log(
  `rebuilt ${date}: ${picks.length} picks, ${multiResult.bets.length} multis, audit reds=${
    audit.checks.filter((c) => c.severity === "red").length
  }`
);