import fs from "fs";
import path from "path";
import type { OddsCacheFile } from "./odds-cache-file.js";
import {
  parseOfferedBookieCachePayload,
  resetOfferedBookieCacheForTests,
  setOfferedBookieBooksByKey,
} from "./offered-bookie-lines.js";

let cachePathOverride: string | null = null;

function parseOddsCacheFile(cachePath: string): Map<string, Record<string, number>> {
  if (!fs.existsSync(cachePath)) return new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, "utf8")) as OddsCacheFile;
    return parseOfferedBookieCachePayload(raw);
  } catch {
    return new Map();
  }
}

export function setOfferedBookieCachePathForTests(cachePath: string | null): void {
  cachePathOverride = cachePath;
  resetOfferedBookieCacheForTests();
}

export function loadOfferedBookieCacheFromDisk(rootDir?: string): void {
  const base = rootDir ?? process.cwd();
  const file = cachePathOverride ?? path.join(base, "public/data/odds-cache.json");
  setOfferedBookieBooksByKey(parseOddsCacheFile(file));
}

export function ensureOfferedBookieCacheLoaded(rootDir?: string): void {
  loadOfferedBookieCacheFromDisk(rootDir);
}