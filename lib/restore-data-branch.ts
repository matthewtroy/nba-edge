import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { retentionMinYmd, SLATE_FOLDER_PATTERN } from "./slate-retention.js";

/** Files at `public/data/` root persisted on the data branch. */
export const DATA_BRANCH_ROOT_FILES = [
  "history.json",
  "results.json",
  "results-summary.json",
  "results-details.json",
  "odds-cache.json",
  "index.json",
  "game-log-cache.json",
  "h2h-season-cache.json",
  "injury-combine-log.json",
  "injury-status-history.json",
  "notify-state.json",
  "team-ppg-cache.json",
  "clv-legs.json",
  "sweep-state.json",
  "sweep-meta.json",
  "scout-meta.json",
  "market-platt.json",
  "calibration-latest.json",
] as const;

/** Nested config persisted on the data branch. */
export const DATA_BRANCH_CONFIG_FILES = ["config/runtime.json"] as const;

/** Required before pipeline reads (results.json is optional on older data commits). */
export const DATA_BRANCH_REQUIRED_ROOT_FILES = [
  "history.json",
  "odds-cache.json",
  "index.json",
  "game-log-cache.json",
] as const;

/** Per-slate artifacts restored for each retained folder on the data branch. */
export const DATA_BRANCH_SLATE_DIR_FILES = [
  "slate.json",
  "meta.json",
  "picks.json",
  "picks-index.json",
  "players.json",
  "multis.json",
  "injuries.json",
  "odds-coverage.json",
  "pre-publish-audit.json",
  "official-card.json",
] as const;

/** Restored for every dated folder on the data branch (cumulative results / settle). */
export const DATA_BRANCH_CUMULATIVE_SLATE_FILES = [
  "results.json",
  "official-card.json",
  "meta.json",
] as const;

/** @deprecated use DATA_BRANCH_SLATE_DIR_FILES */
export const DATA_BRANCH_SLATE_FILES = ["official-card.json"] as const;

const DATA_REF_CANDIDATES = [
  "refs/heads/data",
  "refs/remotes/origin/data",
  "FETCH_HEAD",
] as const;

function refExists(rootDir: string, ref: string): boolean {
  try {
    execFileSync("git", ["rev-parse", "--verify", ref], {
      cwd: rootDir,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/** Pick the git ref that holds origin/data after CI fetch (first match wins). */
export function resolveDataGitRef(rootDir: string): string | null {
  for (const ref of DATA_REF_CANDIDATES) {
    if (refExists(rootDir, ref)) return ref;
  }
  return null;
}

/** Map repo-relative path → blob sha for everything under `public/data` on one ls-tree call. */
function blobIndexOnDataRef(rootDir: string, dataRef: string): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const raw = execFileSync(
      "git",
      ["ls-tree", "-r", "-z", dataRef, "--", "public/data"],
      { cwd: rootDir, maxBuffer: 64 * 1024 * 1024 }
    );
    let i = 0;
    while (i < raw.length) {
      let end = raw.indexOf(0, i);
      if (end < 0) end = raw.length;
      const line = raw.subarray(i, end).toString("utf8");
      i = end + 1;
      const tab = line.indexOf("\t");
      if (tab < 0) continue;
      const meta = line.slice(0, tab);
      const relPath = line.slice(tab + 1);
      const parts = meta.split(/\s+/);
      const sha = parts[2];
      if (sha && relPath) out.set(relPath, sha);
    }
  } catch {
    /* missing tree */
  }
  return out;
}

const GIT_CAT_FILE_BATCH_CHUNK = 200;

function parseCatFileBatchResponse(raw: Buffer, expectedShas: string[]): Map<string, Buffer> {
  const result = new Map<string, Buffer>();
  let offset = 0;
  for (const sha of expectedShas) {
    let lineEnd = raw.indexOf(10, offset);
    if (lineEnd < 0) break;
    const header = raw.subarray(offset, lineEnd).toString("utf8");
    offset = lineEnd + 1;
    const [hdrSha, typ, sizeStr] = header.split(" ");
    if (hdrSha !== sha || typ !== "blob") continue;
    const size = Number(sizeStr);
    if (!Number.isFinite(size) || size < 0) continue;
    result.set(sha, raw.subarray(offset, offset + size));
    offset += size + 1;
  }
  return result;
}

/** `git cat-file --batch` in chunks (one ls-tree indexes paths; avoids per-file git show). */
function readGitBlobsBatch(rootDir: string, shas: string[]): Map<string, Buffer> {
  const unique = [...new Set(shas.map((s) => s.trim()).filter(Boolean))];
  const result = new Map<string, Buffer>();
  for (let i = 0; i < unique.length; i += GIT_CAT_FILE_BATCH_CHUNK) {
    const chunk = unique.slice(i, i + GIT_CAT_FILE_BATCH_CHUNK);
    const stdin = chunk.join("\n") + "\n";
    let raw: Buffer;
    try {
      raw = execFileSync("git", ["cat-file", "--batch"], {
        cwd: rootDir,
        input: stdin,
        maxBuffer: 256 * 1024 * 1024,
      });
    } catch {
      continue;
    }
    for (const [sha, buf] of parseCatFileBatchResponse(raw, chunk)) {
      result.set(sha, buf);
    }
  }
  return result;
}

function readPathsFromDataRef(
  rootDir: string,
  dataRef: string,
  relPaths: string[]
): Map<string, Buffer> {
  const index = blobIndexOnDataRef(rootDir, dataRef);
  const shaForPath = new Map<string, string>();
  const shas: string[] = [];
  for (const p of relPaths) {
    const sha = index.get(p);
    if (!sha) continue;
    shaForPath.set(p, sha);
    shas.push(sha);
  }
  const blobs = readGitBlobsBatch(rootDir, shas);
  const out = new Map<string, Buffer>();
  for (const [p, sha] of shaForPath) {
    const buf = blobs.get(sha);
    if (buf != null) out.set(p, buf);
  }
  return out;
}

function gitShow(rootDir: string, dataRef: string, relPath: string): Buffer | null {
  const got = readPathsFromDataRef(rootDir, dataRef, [relPath]);
  return got.get(relPath) ?? null;
}

/** Read a single file from origin/data without writing disk (for settle regrade on archived slates). */
export function readFileFromDataBranch(rootDir: string, relPath: string): string | null {
  const dataRef = resolveDataGitRef(rootDir);
  if (!dataRef) return null;
  const blob = gitShow(rootDir, dataRef, relPath);
  return blob != null ? blob.toString("utf8") : null;
}

function restoreFromBlob(outPath: string, blob: Buffer): void {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, blob);
}

export class DataBranchRestoreError extends Error {}

/** Every `YYYY-MM-DD` folder on the data branch under `public/data` (not index.json). */
export function listAllSlateFoldersOnDataRef(rootDir: string, dataRef: string): string[] {
  try {
    const raw = execFileSync(
      "git",
      ["ls-tree", "-d", "--name-only", `${dataRef}:public/data`],
      { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return raw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .filter((name) => SLATE_FOLDER_PATTERN.test(name))
      .sort();
  } catch {
    return [];
  }
}

/** Slate folder dates on the data branch within the Sydney retention window (not index.json). */
export function listSlateFoldersOnDataRef(
  rootDir: string,
  dataRef: string,
  now: Date
): string[] {
  const min = retentionMinYmd(now);
  return listAllSlateFoldersOnDataRef(rootDir, dataRef).filter((name) => name >= min);
}

/** Restore must-persist JSON from origin/data into public/data (no-op if data branch missing). */
export function restorePersistedDataFromBranch(
  rootDir: string,
  opts: { requireWhenDataBranch?: boolean } = {}
): {
  restored: string[];
  oddsMapKeys: number;
  dataRef: string | null;
} {
  const require = opts.requireWhenDataBranch ?? true;
  const dataRef = resolveDataGitRef(rootDir);
  const hasData = dataRef != null;

  if (dataRef) {
    console.log(`restore: using git ref ${dataRef}`);
  }

  if (require && !hasData) {
    throw new DataBranchRestoreError("data branch missing — cannot restore persisted JSON");
  }

  if (!hasData) {
    return { restored: [], oddsMapKeys: 0, dataRef: null };
  }

  const dataRoot = path.join(rootDir, "public/data");
  const restoreNow = new Date();
  const allSlateFolders = listAllSlateFoldersOnDataRef(rootDir, dataRef);
  const retainedFolders = listSlateFoldersOnDataRef(rootDir, dataRef, restoreNow);

  const relPaths: string[] = [];
  for (const name of DATA_BRANCH_ROOT_FILES) {
    relPaths.push(`public/data/${name}`);
  }
  for (const name of DATA_BRANCH_CONFIG_FILES) {
    relPaths.push(`public/data/${name}`);
  }

  const blobIndex = blobIndexOnDataRef(rootDir, dataRef);
  for (const [rel] of blobIndex) {
    if (rel.startsWith("public/data/headshots/")) relPaths.push(rel);
  }
  for (const prefix of ["public/data/history", "public/data/evidence", "public/data/odds-archive"]) {
    for (const rel of blobIndex.keys()) {
      if (rel.startsWith(`${prefix}/`)) relPaths.push(rel);
    }
  }
  for (const ymd of allSlateFolders) {
    for (const name of DATA_BRANCH_CUMULATIVE_SLATE_FILES) {
      relPaths.push(`public/data/${ymd}/${name}`);
    }
  }
  for (const ymd of retainedFolders) {
    for (const name of DATA_BRANCH_SLATE_DIR_FILES) {
      relPaths.push(`public/data/${ymd}/${name}`);
    }
  }

  let pathsToRead = [...new Set(relPaths)];
  let blobsByPath = readPathsFromDataRef(rootDir, dataRef, pathsToRead);
  const hasSlateJson = [...blobsByPath.keys()].some((r) => r.endsWith("/slate.json"));
  if (!hasSlateJson) {
    for (const rel of blobIndex.keys()) {
      if (/\/official-card\.json$/.test(rel)) pathsToRead.push(rel);
    }
    pathsToRead = [...new Set(pathsToRead)];
    blobsByPath = readPathsFromDataRef(rootDir, dataRef, pathsToRead);
  }

  const restored: string[] = [];
  for (const [rel, blob] of blobsByPath) {
    const out = path.join(rootDir, rel);
    restoreFromBlob(out, blob);
    restored.push(rel);
  }

  if (require && hasData) {
    const missingRoot = DATA_BRANCH_REQUIRED_ROOT_FILES.filter((name) => {
      const rel = `public/data/${name}`;
      return !restored.includes(rel) && !fs.existsSync(path.join(dataRoot, name));
    });
    if (missingRoot.length) {
      throw new DataBranchRestoreError(
        `data branch restore incomplete: missing ${missingRoot.join(", ")}`
      );
    }
  }

  if (allSlateFolders.length) {
    console.log(
      `restore: all slate folders on data branch (${allSlateFolders.join(", ")})`
    );
  }
  if (retainedFolders.length) {
    console.log(`restore: retained for display (${retainedFolders.join(", ")})`);
  }

  let oddsMapKeys = 0;
  const oddsCachePath = path.join(dataRoot, "odds-cache.json");
  if (fs.existsSync(oddsCachePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(oddsCachePath, "utf8")) as {
        oddsMap?: Record<string, unknown>;
      };
      oddsMapKeys = Object.keys(parsed.oddsMap ?? {}).length;
    } catch {
      oddsMapKeys = 0;
    }
  }
  console.log(`restore: odds-cache oddsMap ${oddsMapKeys}`);
  if (restored.length) {
    console.log(
      `data branch restore: ${restored.length} file(s) → public/data (${restored
        .map((r) => path.basename(r))
        .join(", ")})`
    );
  }
  return { restored, oddsMapKeys, dataRef };
}

/** True when origin/data (or local data) is reachable after fetch. */
export function dataBranchPresentOnRemote(rootDir: string): boolean {
  return (
    refExists(rootDir, "refs/heads/data") || refExists(rootDir, "refs/remotes/origin/data")
  );
}