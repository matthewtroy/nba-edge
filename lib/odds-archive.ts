import fs from "fs";
import path from "path";
import { gzipSync, gunzipSync } from "zlib";

const ARCHIVE_ROOT = "odds-archive";

export function oddsArchiveRelDir(utc: Date): string {
  const ymd = utc.toISOString().slice(0, 10);
  return path.join(ARCHIVE_ROOT, ymd);
}

export function oddsArchiveFileName(eventId: string, utc: Date): string {
  const hh = utc.getUTCHours().toString().padStart(2, "0");
  const mm = utc.getUTCMinutes().toString().padStart(2, "0");
  return `${eventId}-${hh}${mm}.json.gz`;
}

/** Append gzip JSON under public/data/odds-archive (data branch only). */
export function appendOddsArchivePayload(
  dataRoot: string,
  eventId: string,
  payload: unknown,
  pulledAt: Date
): string {
  const dir = path.join(dataRoot, oddsArchiveRelDir(pulledAt));
  fs.mkdirSync(dir, { recursive: true });
  const name = oddsArchiveFileName(eventId, pulledAt);
  const filePath = path.join(dir, name);
  const gz = gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  fs.writeFileSync(filePath, gz);
  return path.relative(dataRoot, filePath);
}

/** Count all archive gzip files (never-shrink guard). */
export function countOddsArchiveFiles(dataRoot: string): number {
  const root = path.join(dataRoot, ARCHIVE_ROOT);
  if (!fs.existsSync(root)) return 0;
  let n = 0;
  const walk = (d: string) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name.endsWith(".json.gz")) n += 1;
    }
  };
  walk(root);
  return n;
}

/** Rough bytes per night for ops doc (~10 games × 4 pulls × ~35KB gzip). */
export function estimateOddsArchiveBytesPerNight(
  games = 10,
  pullsPerGame = 4,
  avgGzipBytes = 35_000
): number {
  return games * pullsPerGame * avgGzipBytes;
}

export function historicalArchiveFileName(eventId: string): string {
  return `historical-${eventId}.json.gz`;
}

export function historicalArchiveAbsPath(dataRoot: string, dateYmd: string, eventId: string): string {
  return path.join(dataRoot, ARCHIVE_ROOT, dateYmd, historicalArchiveFileName(eventId));
}

export function historicalArchiveExists(dataRoot: string, dateYmd: string, eventId: string): boolean {
  return fs.existsSync(historicalArchiveAbsPath(dataRoot, dateYmd, eventId));
}

/** Gzip raw historical odds payload under odds-archive/<date>/historical-<eventId>.json.gz */
export function appendHistoricalOddsArchivePayload(
  dataRoot: string,
  dateYmd: string,
  eventId: string,
  payload: unknown
): string {
  const dir = path.join(dataRoot, ARCHIVE_ROOT, dateYmd);
  fs.mkdirSync(dir, { recursive: true });
  const name = historicalArchiveFileName(eventId);
  const filePath = path.join(dir, name);
  const gz = gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  fs.writeFileSync(filePath, gz);
  return path.relative(dataRoot, filePath);
}

export function readHistoricalOddsArchivePayload(
  dataRoot: string,
  dateYmd: string,
  eventId: string
): unknown | null {
  const filePath = historicalArchiveAbsPath(dataRoot, dateYmd, eventId);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(gunzipSync(fs.readFileSync(filePath)).toString("utf8"));
  } catch {
    return null;
  }
}

export function listHistoricalArchiveEventIds(dataRoot: string, dateYmd: string): string[] {
  const dir = path.join(dataRoot, ARCHIVE_ROOT, dateYmd);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.startsWith("historical-") && n.endsWith(".json.gz"))
    .map((n) => n.replace(/^historical-/, "").replace(/\.json\.gz$/, ""));
}