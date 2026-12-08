/**
 * Data branch only: drop no-op rows from public/data/injury-status-history.json
 * (same from/to, spurious Out→Out). Run from repo root after checkout of data branch.
 *
 * Usage:
 *   git checkout data
 *   npx tsx scripts/cleanup-injury-status-history.ts
 */
import path from "path";
import {
  INJURY_STATUS_HISTORY_FILE,
  loadInjuryStatusHistoryFile,
  sanitizeInjuryStatusHistory,
  writeInjuryStatusHistoryFile,
} from "../lib/injury-status-history.js";

const root = process.cwd();
const filePath = path.join(root, "public/data", INJURY_STATUS_HISTORY_FILE);

const before = loadInjuryStatusHistoryFile(filePath);
const after = sanitizeInjuryStatusHistory(before);
const removed = before.changes.length - after.changes.length;

writeInjuryStatusHistoryFile(filePath, after);
console.log(
  `cleanup-injury-status-history: ${before.changes.length} → ${after.changes.length} (${removed} removed)`
);