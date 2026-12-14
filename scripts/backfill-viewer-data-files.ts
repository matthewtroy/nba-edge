#!/usr/bin/env tsx
/** Local/dev: build picks-index, players, results-summary, results-details under public/data (data branch only in CI). */
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types.js";
import type { ResultsSlice } from "../lib/results-types.js";
import { buildPicksViewerFiles } from "../lib/picks-viewer-bundle.js";
import { buildResultsViewerFiles } from "../lib/results-viewer-bundle.js";

const root = process.cwd();
const dataRoot = path.join(root, "public/data");

function writeJson(p: string, data: unknown): void {
  fs.writeFileSync(p, JSON.stringify(data));
}

for (const name of fs.readdirSync(dataRoot)) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(name)) continue;
  const dir = path.join(dataRoot, name);
  const picksPath = path.join(dir, "picks.json");
  if (!fs.existsSync(picksPath)) continue;
  const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
  const viewer = buildPicksViewerFiles(picks);
  writeJson(path.join(dir, "picks-index.json"), viewer.index);
  writeJson(path.join(dir, "players.json"), viewer.players);
  console.log(
    `slate ${name}: picks-index ${JSON.stringify(viewer.index).length} B · players ${JSON.stringify(viewer.players).length} B`
  );
}

const resultsPath = path.join(dataRoot, "results.json");
if (fs.existsSync(resultsPath)) {
  const slice = JSON.parse(fs.readFileSync(resultsPath, "utf8")) as ResultsSlice;
  const { summary, details } = buildResultsViewerFiles(slice);
  writeJson(path.join(dataRoot, "results-summary.json"), summary);
  writeJson(path.join(dataRoot, "results-details.json"), details);
  console.log(
    `results summary ${JSON.stringify(summary).length} B · details ${JSON.stringify(details).length} B`
  );
}