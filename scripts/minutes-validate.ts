#!/usr/bin/env tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { readRostersFile, type RostersFile } from "../lib/rosters-file.js";
import { buildMinutesValidateReport } from "../lib/minutes-validate-report.js";
import { formatSpotCheckLines } from "../lib/spot-check-run.js";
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

function loadSlate(date: string, fromBranch: boolean) {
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
  const date = parseArg("--date");
  const fromBranch = process.argv.includes("--data-branch");
  if (!date) {
    console.error("usage: npm run minutes:validate -- --date YYYY-MM-DD [--data-branch]");
    process.exit(1);
  }
  const bundle = loadSlate(date, fromBranch);
  if (!bundle) {
    console.error(`minutes-validate: no slate for ${date}`);
    process.exit(2);
  }
  const cache = fromBranch
    ? (() => {
        const raw = gitShow("public/data/game-log-cache.json");
        if (!raw) return loadGameLogCache(dataRoot);
        return JSON.parse(raw) as ReturnType<typeof loadGameLogCache>;
      })()
    : loadGameLogCache(dataRoot);

  let missed: MissedAnglesFile | null = null;
  const missedRaw = fromBranch
    ? gitShow("public/data/missed-angles.json")
    : fs.existsSync(path.join(dataRoot, "missed-angles.json"))
      ? fs.readFileSync(path.join(dataRoot, "missed-angles.json"), "utf8")
      : null;
  if (missedRaw) {
    try {
      missed = JSON.parse(missedRaw) as MissedAnglesFile;
    } catch {
      missed = null;
    }
  }
  if (!missed?.entries?.length) {
    const seed = path.join(rootDir, "config/missed-angles-seed.json");
    if (fs.existsSync(seed)) missed = JSON.parse(fs.readFileSync(seed, "utf8")) as MissedAnglesFile;
  }

  const report = buildMinutesValidateReport({
    slateDate: date,
    picks: bundle.picks,
    slate: bundle.slate,
    injuries: bundle.injuries,
    cache,
    rosters: bundle.rosters,
    missedAngles: missed,
  });

  console.log(
    `minutes-validate ${date} · MAE ${report.maeOverall.toFixed(2)} · actuals ${report.withActual}/${report.playerCount}`
  );
  console.log(
    `beneficiaries MAE ${report.maeBeneficiaries.toFixed(2)} · returners ${report.maeReturners.toFixed(2)}`
  );
  if (report.pendingGames.length) {
    console.log(`pending: ${report.pendingGames.join("; ")}`);
  }
  console.log("top misses:");
  for (const row of report.topMisses) {
    console.log(
      `  ${row.playerName} fc=${row.forecast.toFixed(1)} act=${row.actual?.toFixed(1)} err=${row.error?.toFixed(1)}`
    );
  }
  console.log(
    `spot-check ${report.spotChecks.passCount} pass / ${report.spotChecks.failCount} fail`
  );
  for (const line of formatSpotCheckLines(report.spotChecks)) {
    console.log(line);
  }
}

main();