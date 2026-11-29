#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { fromDataBranch } from "../lib/model-calibration-offline.js";
import { formatAuditMarkdown, runAngleFirstAudit } from "../lib/angle-first-audit.js";

const STORE_DOC =
  process.env.ANGLE_FIRST_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/angle-first-selection-2026-11-30.md";

function main(): number {
  let cache: GameLogCacheFile;
  try {
    cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  } catch (e) {
    console.error("Need data branch game-log-cache:", e);
    return 1;
  }
  const result = runAngleFirstAudit(cache);
  const md = formatAuditMarkdown(result);
  fs.mkdirSync(path.dirname(STORE_DOC), { recursive: true });
  fs.writeFileSync(STORE_DOC, md);
  console.log(md);
  console.log(`\nWrote ${STORE_DOC}`);
  console.log(
    JSON.stringify(
      {
        acceptancePass: result.acceptance.pass,
        absenceShare: result.acceptance.absenceShareOnInjuryTeams,
        priceOnlyHighEv: result.acceptance.priceOnlyShareHighEv,
        built: result.multis.built,
      },
      null,
      2
    )
  );
  return result.acceptance.pass ? 0 : 1;
}

process.exit(main());