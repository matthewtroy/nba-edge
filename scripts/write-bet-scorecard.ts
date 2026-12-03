#!/usr/bin/env tsx
/**
 * Write evidence/bet-scorecard.md from a data root (official cards, drafts, results).
 * Does not call the Odds API. Pass a data root; default is public/data.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBetScorecard, renderBetScorecardMarkdown } from "../lib/bet-scorecard.js";
import { loadScorecardBets } from "../lib/bet-scorecard-load.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.resolve(process.argv[2] ?? path.join(rootDir, "public/data"));
const evidencePath = path.join(rootDir, "evidence", "bet-scorecard.md");
const jsonPath = path.join(dataRoot, "bet-scorecard.json");

const bets = loadScorecardBets(dataRoot);
const card = buildBetScorecard(bets, new Date());
fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
fs.writeFileSync(evidencePath, renderBetScorecardMarkdown(card));
if (fs.existsSync(dataRoot)) {
  fs.writeFileSync(jsonPath, `${JSON.stringify(card, null, 2)}\n`);
}
console.log(
  `bet scorecard: ${card.bets} bets (${card.draftBets} draft) → ${evidencePath}`
);
