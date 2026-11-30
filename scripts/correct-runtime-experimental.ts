#!/usr/bin/env npx tsx
import path from "path";
import { fileURLToPath } from "url";
import { correctRuntimeFromLatestBacktest } from "../lib/correct-runtime-experimental.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const result = correctRuntimeFromLatestBacktest(dataRoot);
if (!result) {
  console.log("correct-runtime: no backtest-latest.json — no change");
  process.exit(0);
}
console.log(
  `correct-runtime: experimentalCard=${result.experimentalCard} corrected=${result.corrected}` +
    (result.reason ? ` reason=${result.reason}` : "")
);