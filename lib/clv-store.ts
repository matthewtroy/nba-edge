import fs from "fs";
import path from "path";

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
  laterPrice?: number;
  laterAt?: string;
  tags?: string[];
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

export function mergeClvClosing(
  store: ClvStoreFile,
  records: ClvLegRecord[]
): void {
  for (const r of records) {
    const prev = store.legs[r.legId];
    store.legs[r.legId] = { ...prev, ...r };
  }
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