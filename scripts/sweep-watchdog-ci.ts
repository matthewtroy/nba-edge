import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { readSweepMeta } from "../lib/sweep-meta.js";
import { formatSweepWatchdogCiWarning } from "../lib/sweep-watchdog.js";
import type { InjuryEntry, SlateGame } from "../lib/types.js";
import { injuriesBranchLagVsOfficialReport } from "../lib/injuries-freshness-audit.js";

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

function injuriesBranchLagWarning(): string | null {
  const indexPath = path.join(outDir, "index.json");
  if (!fs.existsSync(indexPath)) return null;
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as { defaultDate?: string };
  const date = index.defaultDate;
  if (!date) return null;
  const branchPath = path.join(outDir, date, "injuries.json");
  if (!fs.existsSync(branchPath)) return null;
  const rows = JSON.parse(fs.readFileSync(branchPath, "utf8")) as InjuryEntry[];
  const lag = injuriesBranchLagVsOfficialReport({ entries: rows });
  return lag.warn ? `injuries branch lag: ${lag.detail}` : null;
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

const lagLine = injuriesBranchLagWarning();
if (lagLine) {
  console.log(`::warning::${lagLine}`);
}