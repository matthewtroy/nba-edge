/**
 * One-shot data repair: revert 2026-12-07 to draft on the data branch.
 * Removes official-card.json and draft-only meta/index status; keeps scout, picks, multis, prices.
 *
 * Run from repo root after restore-data: npx tsx scripts/repair-draft-2026-12-07-official.ts
 * Then remove the file on `data` (persist copy does not delete orphans):
 *   git worktree + `git rm public/data/2026-12-07/official-card.json` + push origin data,
 *   or re-run this script and copy staging with an explicit rm before `git add -u`.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { computeSlateStatus } from "../lib/slate-publication.js";
import type { DataIndexFile } from "../lib/data-index.js";
import type { MetaJson, SlateGame } from "../lib/types.js";

const SLATE = "2026-12-07";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "public/data");
const SLATE_DIR = path.join(DATA, SLATE);

function main(): void {
  const officialPath = path.join(SLATE_DIR, "official-card.json");
  const metaPath = path.join(SLATE_DIR, "meta.json");
  const slatePath = path.join(SLATE_DIR, "slate.json");
  const indexPath = path.join(DATA, "index.json");

  if (fs.existsSync(officialPath)) {
    fs.unlinkSync(officialPath);
    console.log(`repair: removed ${officialPath}`);
  }

  if (fs.existsSync(metaPath) && fs.existsSync(slatePath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as MetaJson;
    const slate = JSON.parse(fs.readFileSync(slatePath, "utf8")) as SlateGame[];
    delete meta.officialCard;
    const { status, statusLabel } = computeSlateStatus(slate, meta, null, new Date());
    meta.slatePublicationStatus = status;
    meta.slateStatusLabel = statusLabel;
    fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
    console.log(`repair: meta ${SLATE} → ${status}`);
  }

  if (fs.existsSync(indexPath)) {
    const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as DataIndexFile;
  const entry = index.dates.find((d) => d.date === SLATE);
    if (entry && fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as MetaJson;
      const slate = JSON.parse(fs.readFileSync(slatePath, "utf8")) as SlateGame[];
      const { status, statusLabel } = computeSlateStatus(slate, meta, null, new Date());
      entry.status = status;
      entry.statusLabel = statusLabel;
      index.updatedAt = new Date().toISOString();
      fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
      console.log(`repair: index ${SLATE} → ${status}`);
    }
  }

  console.log(`repair: ${SLATE} draft restore done (picks/multis/scout unchanged)`);
}

main();