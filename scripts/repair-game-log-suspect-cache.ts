#!/usr/bin/env npx tsx
/**
 * One-off: re-run game-log suspect validation + ESPN re-fetch for cached players.
 * Usage: npx tsx scripts/repair-game-log-suspect-cache.ts [--data-dir public/data]
 */
import path from "path";
import { loadGameLogCache, saveGameLogCache } from "../lib/game-log-cache.js";
import { validateGameLogCacheSuspects } from "../lib/game-log-ingest.js";

const root = path.resolve(import.meta.dirname, "..");
const dataArg = process.argv.indexOf("--data-dir");
const outDir = path.resolve(
  root,
  dataArg >= 0 ? process.argv[dataArg + 1]! : "public/data"
);

const cache = loadGameLogCache(outDir);
const report = await validateGameLogCacheSuspects(outDir, cache, {
  concurrency: 3,
  network: true,
});
saveGameLogCache(outDir, cache);
console.log(
  JSON.stringify({
    outDir,
    repairedPlayers: report.repairedPlayers,
    suspectCount: report.suspectCount,
  })
);