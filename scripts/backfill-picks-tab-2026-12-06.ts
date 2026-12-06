#!/usr/bin/env tsx
/** One-off: snapshot picksTabLegs onto 2026-12-06 official-card from frozen picks.json */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import { freezePicksTabLegs } from "../lib/picks-tab-freeze.js";
import type { OfficialCardFile } from "../lib/official-card-time.js";
import type { MultiBet, PickLeg } from "../lib/types.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const slate = "2026-12-06";
restorePersistedDataFromBranch(root);
const dir = path.join(root, "public/data", slate);
const card = JSON.parse(
  fs.readFileSync(path.join(dir, "official-card.json"), "utf8")
) as OfficialCardFile;
const picks = JSON.parse(fs.readFileSync(path.join(dir, "picks.json"), "utf8")) as PickLeg[];
const multisRaw = JSON.parse(fs.readFileSync(path.join(dir, "multis.json"), "utf8")) as {
  bets?: MultiBet[];
};
const multis = multisRaw.bets ?? [];
card.picksTabLegs = freezePicksTabLegs({ picks, multis });
fs.writeFileSync(path.join(dir, "official-card.json"), `${JSON.stringify(card, null, 2)}\n`);
console.log(`backfill ${slate}: ${card.picksTabLegs.length} picksTabLegs`);