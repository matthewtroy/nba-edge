#!/usr/bin/env tsx
/**
 * Run angle/minutes spot checks against current data (local public/data or origin/data).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { readRostersFile, readRostersFromDataBranch, type RostersFile } from "../lib/rosters-file.js";
import { runSpotChecks, formatSpotCheckLines } from "../lib/spot-check-run.js";
import type { MissedAnglesFile } from "../lib/missed-angles.js";
import { slateDataDir } from "../lib/data-index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataRoot = path.join(rootDir, "public/data");

function parseArg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const GIT_SHOW_MAX_BUFFER = 128 * 1024 * 1024;

function gitShow(file: string): string | null {
  try {
    return execFileSync("git", ["show", `origin/data:${file}`], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: GIT_SHOW_MAX_BUFFER,
    });
  } catch {
    return null;
  }
}

function loadSlateBundle(date: string, fromBranch: boolean): {
  picks: PickLeg[];
  slate: SlateGame[];
  injuries: InjuryEntry[];
  rosters: RostersFile | null;
} | null {
  const prefix = `public/data/${date}`;
  if (fromBranch) {
    const picksRaw = gitShow(`${prefix}/picks.json`);
    const slateRaw = gitShow(`${prefix}/slate.json`);
    const injRaw = gitShow(`${prefix}/injuries.json`);
    if (!picksRaw || !slateRaw) return null;
    let rosters: RostersFile | null = null;
    try {
      const r = gitShow("public/data/rosters.json");
      if (r) rosters = JSON.parse(r) as RostersFile;
    } catch {
      rosters = null;
    }
    return {
      picks: JSON.parse(picksRaw) as PickLeg[],
      slate: JSON.parse(slateRaw) as SlateGame[],
      injuries: injRaw ? (JSON.parse(injRaw) as InjuryEntry[]) : [],
      rosters,
    };
  }
  const dir = slateDataDir(dataRoot, date);
  if (!fs.existsSync(path.join(dir, "picks.json"))) return null;
  return {
    picks: JSON.parse(fs.readFileSync(path.join(dir, "picks.json"), "utf8")) as PickLeg[],
    slate: JSON.parse(fs.readFileSync(path.join(dir, "slate.json"), "utf8")) as SlateGame[],
    injuries: JSON.parse(fs.readFileSync(path.join(dir, "injuries.json"), "utf8")) as InjuryEntry[],
    rosters: readRostersFile(dataRoot),
  };
}

function main(): void {
  const date = parseArg("--date") ?? process.env.SPOT_CHECK_DATE;
  const fromBranch = process.argv.includes("--data-branch") || !fs.existsSync(slateDataDir(dataRoot, date ?? ""));
  if (!date) {
    console.error("usage: npm run spot:check -- --date YYYY-MM-DD [--data-branch]");
    process.exit(1);
  }
  const bundle = loadSlateBundle(date, fromBranch);
  if (!bundle) {
    console.error(`spot-check: no slate data for ${date} (${fromBranch ? "origin/data" : "local"})`);
    process.exit(2);
  }
  const cache = fromBranch
    ? (() => {
        const raw = gitShow("public/data/game-log-cache.json");
        if (!raw) return loadGameLogCache(dataRoot);
        return JSON.parse(raw) as ReturnType<typeof loadGameLogCache>;
      })()
    : loadGameLogCache(dataRoot);

  let missedAngles: MissedAnglesFile | null = null;
  const missedRaw = fromBranch
    ? gitShow("public/data/missed-angles.json")
    : fs.existsSync(path.join(dataRoot, "missed-angles.json"))
      ? fs.readFileSync(path.join(dataRoot, "missed-angles.json"), "utf8")
      : null;
  if (missedRaw) {
    try {
      missedAngles = JSON.parse(missedRaw) as MissedAnglesFile;
    } catch {
      missedAngles = null;
    }
  }
  if (!missedAngles?.entries?.length) {
    const seedPath = path.join(rootDir, "config/missed-angles-seed.json");
    if (fs.existsSync(seedPath)) {
      missedAngles = JSON.parse(fs.readFileSync(seedPath, "utf8")) as MissedAnglesFile;
    }
  }

  const result = runSpotChecks({
    slateDate: date,
    picks: bundle.picks,
    slate: bundle.slate,
    injuries: bundle.injuries,
    cache,
    rosters: bundle.rosters,
    missedAngles,
  });

  console.log(`spot-check ${date} · ${result.passCount} pass / ${result.failCount} fail`);
  for (const line of formatSpotCheckLines(result)) {
    console.log(line);
  }
  process.exit(result.failCount > 0 ? 1 : 0);
}

main();