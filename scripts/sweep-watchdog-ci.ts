import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { readSweepMeta } from "../lib/sweep-meta.js";
import { formatSweepWatchdogCiWarning } from "../lib/sweep-watchdog.js";
import type { SlateGame } from "../lib/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public/data");

function upcomingSlateFromDisk(now: Date): SlateGame[] {
  const indexPath = path.join(outDir, "index.json");
  if (!fs.existsSync(indexPath)) return [];
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as {
    defaultDate?: string;
  };
  const date = index.defaultDate;
  if (!date) return [];
  const slatePath = path.join(outDir, date, "slate.json");
  if (!fs.existsSync(slatePath)) return [];
  return JSON.parse(fs.readFileSync(slatePath, "utf8")) as SlateGame[];
}

const now = new Date();
const meta = readSweepMeta(outDir);
const slate = upcomingSlateFromDisk(now);
const line = formatSweepWatchdogCiWarning(meta?.lastSweepAt, slate, now);
if (line) {
  console.log(`::warning::${line}`);
} else {
  console.log(
    `sweep-watchdog: ok (lastSweepAt=${meta?.lastSweepAt ?? "none"}, slate ${slate.length} game(s))`
  );
}