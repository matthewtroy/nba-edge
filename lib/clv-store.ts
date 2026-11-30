import fs from "fs";
import path from "path";
import { legClvRatio } from "./clv-math.js";
import type { ClvTrackGroup } from "./clv-groups.js";

export type ClvCloseSource = "early" | "final";

export interface ClvLegRecord {
  legId: string;
  gameId: string;
  slateDate: string;
  publishedPrice: number;
  publishedBookie: string;
  openPrice?: number;
  closingPrice?: number;
  closingBestPrice?: number;
  closingBestBookie?: string;
  closingAt?: string;
  closeSource?: ClvCloseSource;
  closeMissing?: boolean;
  closeMissingReason?: string;
  clvSameBook?: number;
  clvVsBestClose?: number;
  laterPrice?: number;
  laterAt?: string;
  tags?: string[];
  groups?: ClvTrackGroup[];
  tier?: import("./leg-tier.js").StoredLegTier;
  market?: string;
  probability?: number;
  officialBet?: boolean;
}

export interface ClvStoreFile {
  version: 1;
  legs: Record<string, ClvLegRecord>;
  updatedAt: string;
}

export const CLV_STORE_FILE = "clv-legs.json";

export function emptyClvStore(now: Date): ClvStoreFile {
  return { version: 1, legs: {}, updatedAt: now.toISOString() };
}

export function loadClvStore(dataRoot: string): ClvStoreFile {
  const p = path.join(dataRoot, CLV_STORE_FILE);
  if (!fs.existsSync(p)) return emptyClvStore(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as ClvStoreFile;
    if (raw?.version === 1) return raw;
  } catch {
    /* */
  }
  return emptyClvStore(new Date());
}

export function writeClvStore(dataRoot: string, store: ClvStoreFile): void {
  store.updatedAt = new Date().toISOString();
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.writeFileSync(path.join(dataRoot, CLV_STORE_FILE), `${JSON.stringify(store, null, 2)}\n`);
}

export function attachComputedClv(rec: ClvLegRecord): ClvLegRecord {
  if (rec.closeMissing) {
    const { clvSameBook: _a, clvVsBestClose: _b, ...rest } = rec;
    return { ...rest, clvSameBook: undefined, clvVsBestClose: undefined };
  }
  const out: ClvLegRecord = { ...rec };
  if (rec.closingPrice != null && rec.closingPrice > 1) {
    const v = legClvRatio(rec.publishedPrice, rec.closingPrice);
    out.clvSameBook = v ?? undefined;
  } else {
    out.clvSameBook = undefined;
  }
  if (rec.closingBestPrice != null && rec.closingBestPrice > 1) {
    const v = legClvRatio(rec.publishedPrice, rec.closingBestPrice);
    out.clvVsBestClose = v ?? undefined;
  } else {
    out.clvVsBestClose = undefined;
  }
  return out;
}

export function mergeClvClosing(
  store: ClvStoreFile,
  records: ClvLegRecord[]
): void {
  for (const raw of records) {
    const r = attachComputedClv(raw);
    const prev = store.legs[r.legId];
    if (!prev) {
      store.legs[r.legId] = r;
      continue;
    }
    const prevFinal = prev.closeSource === "final";
    const incomingEarly = r.closeSource === "early";
    if (prevFinal && incomingEarly) continue;
    store.legs[r.legId] = attachComputedClv({ ...prev, ...r });
  }
}

export function clvLegsEntryCount(store: ClvStoreFile | null | undefined): number {
  if (!store || store.version !== 1) return 0;
  return Object.keys(store.legs ?? {}).length;
}

export function mergeClvLaterPrice(
  store: ClvStoreFile,
  legId: string,
  laterPrice: number,
  at: string
): void {
  const prev = store.legs[legId];
  if (!prev) return;
  store.legs[legId] = { ...prev, laterPrice, laterAt: at };
}