import fs from "fs";
import path from "path";
import {
  attachComputedClv,
  clvLegsEntryCount,
  CLV_STORE_FILE,
  emptyClvStore,
  mergeClvClosing,
  mergeClvLaterPrice,
  type ClvLegRecord,
  type ClvStoreFile,
} from "./clv-store-ui.js";

export type { ClvCloseSource, ClvLegRecord, ClvStoreFile } from "./clv-store-ui.js";
export {
  attachComputedClv,
  clvLegsEntryCount,
  CLV_STORE_FILE,
  emptyClvStore,
  mergeClvClosing,
  mergeClvLaterPrice,
} from "./clv-store-ui.js";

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