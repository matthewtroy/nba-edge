import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fromDataBranch } from "./model-calibration-offline.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function tryFromDataBranch(rel: string): string | null {
  try {
    return fromDataBranch(rel);
  } catch {
    return null;
  }
}

export function readJsonLocalOrBranch<T>(dataRoot: string, rel: string): T {
  const local = path.join(dataRoot, rel.replace(/^public\/data\//, ""));
  if (fs.existsSync(local)) {
    return JSON.parse(fs.readFileSync(local, "utf8")) as T;
  }
  return JSON.parse(fromDataBranch(rel)) as T;
}

export { ROOT as BACKTEST_REPO_ROOT };