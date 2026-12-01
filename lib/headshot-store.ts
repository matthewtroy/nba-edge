import fs from "fs";
import path from "path";
import {
  HEADSHOT_MAX_AGE_MS,
  HEADSHOTS_SUBDIR,
  selfHostedHeadshotRelPath,
} from "./headshot-paths.js";

export { HEADSHOT_MAX_AGE_MS, HEADSHOTS_SUBDIR, selfHostedHeadshotRelPath } from "./headshot-paths.js";

export function headshotsDir(dataRoot: string): string {
  return path.join(dataRoot, HEADSHOTS_SUBDIR);
}

export function headshotFilePath(dataRoot: string, playerId: string): string {
  return path.join(headshotsDir(dataRoot), `${playerId}.png`);
}

export function selfHostedHeadshotFileExists(dataRoot: string, playerId: string): boolean {
  const p = headshotFilePath(dataRoot, playerId);
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function headshotFileAgeMs(dataRoot: string, playerId: string): number | null {
  const p = headshotFilePath(dataRoot, playerId);
  try {
    const st = fs.statSync(p);
    return Date.now() - st.mtimeMs;
  } catch {
    return null;
  }
}

export function listCachedHeadshotIds(dataRoot: string): Set<string> {
  const dir = headshotsDir(dataRoot);
  const out = new Set<string>();
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const m = /^(\d+)\.png$/i.exec(name);
    if (m) out.add(m[1]!);
  }
  return out;
}