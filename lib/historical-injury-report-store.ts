import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { BACKTEST_REPO_ROOT, tryFromDataBranch } from "./backtest-data-read.js";
import { resolveDataGitRef } from "./restore-data-branch.js";

export type HistoricalInjuryReportFile = {
  reportTime: string;
  url: string;
  players: { name: string; status: string }[];
  fetchedAt: string;
  playersParsed: number;
};

export function injuryReportFileName(reportTimeIso: string): string {
  return `${reportTimeIso.replace(/:/g, "_")}.json`;
}

export function injuryReportRelPath(slateYmd: string, reportTimeIso: string): string {
  return path.posix.join(
    "history",
    slateYmd,
    "injury-reports",
    injuryReportFileName(reportTimeIso)
  );
}

export function injuryReportAbsPath(
  dataRoot: string,
  slateYmd: string,
  reportTimeIso: string
): string {
  return path.join(dataRoot, injuryReportRelPath(slateYmd, reportTimeIso));
}

export function injuryReportsDir(dataRoot: string, slateYmd: string): string {
  return path.join(dataRoot, "history", slateYmd, "injury-reports");
}

export function writeInjuryReportFile(
  dataRoot: string,
  slateYmd: string,
  file: HistoricalInjuryReportFile
): string {
  const out = injuryReportAbsPath(dataRoot, slateYmd, file.reportTime);
  atomicWriteJsonSync(out, file);
  return out;
}

export function reportTimeFromStoredFileName(name: string): string | null {
  const m = name.match(/^(.+)\.json$/);
  if (!m) return null;
  return m[1]!.replace(/_/g, ":");
}

function parseReportFile(raw: string, fileName: string): HistoricalInjuryReportFile | null {
  try {
    const parsed = JSON.parse(raw) as HistoricalInjuryReportFile;
    if (!parsed?.reportTime || !Array.isArray(parsed.players)) return null;
    if (!parsed.url) parsed.url = "";
    return parsed;
  } catch {
    return null;
  }
}

export function listInjuryReportsOnDisk(dataRoot: string, slateYmd: string): HistoricalInjuryReportFile[] {
  const dir = injuryReportsDir(dataRoot, slateYmd);
  if (!fs.existsSync(dir)) return [];
  const out: HistoricalInjuryReportFile[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const p = path.join(dir, name);
    const file = parseReportFile(fs.readFileSync(p, "utf8"), name);
    if (file) out.push(file);
  }
  return out.sort(
    (a, b) => Date.parse(a.reportTime) - Date.parse(b.reportTime)
  );
}

export function listInjuryReportsFromDataBranch(slateYmd: string): HistoricalInjuryReportFile[] {
  try {
    const dataRef = resolveDataGitRef(BACKTEST_REPO_ROOT);
    if (!dataRef) return [];
    const prefix = `public/data/history/${slateYmd}/injury-reports/`;
    const raw = execFileSync(
      "git",
      ["ls-tree", "-r", "--name-only", dataRef, prefix],
      {
        cwd: BACKTEST_REPO_ROOT,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }
    );
    const out: HistoricalInjuryReportFile[] = [];
    for (const rel of raw.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const branch = tryFromDataBranch(rel);
      if (!branch) continue;
      const name = path.basename(rel);
      const file = parseReportFile(branch, name);
      if (file) out.push(file);
    }
    return out.sort((a, b) => Date.parse(a.reportTime) - Date.parse(b.reportTime));
  } catch {
    return [];
  }
}

export function loadInjuryReportsForSlate(
  dataRoot: string,
  slateYmd: string
): HistoricalInjuryReportFile[] {
  const local = listInjuryReportsOnDisk(dataRoot, slateYmd);
  if (local.length) return local;
  return listInjuryReportsFromDataBranch(slateYmd);
}