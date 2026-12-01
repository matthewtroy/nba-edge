import fs from "fs";
import path from "path";
import {
  SWEEP_LOCK_MS,
  SWEEP_META_FILE,
  type SweepMetaFile,
  type SweepMetaSource,
} from "./sweep-meta-ui.js";

export type { SweepMetaFile, SweepMetaSource } from "./sweep-meta-ui.js";
export { SWEEP_LOCK_MS, SWEEP_META_FILE } from "./sweep-meta-ui.js";

export function sweepMetaPath(outDir: string): string {
  return path.join(outDir, SWEEP_META_FILE);
}

export function readSweepMeta(outDir: string): SweepMetaFile | null {
  const p = sweepMetaPath(outDir);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as SweepMetaFile;
  } catch {
    return null;
  }
}

function writeSweepMeta(outDir: string, payload: SweepMetaFile): void {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(sweepMetaPath(outDir), `${JSON.stringify(payload, null, 2)}\n`);
}

/** Persist heartbeat for injury sweep / pipeline piggyback (data branch). */
export function touchLastSweepAt(
  outDir: string,
  source: SweepMetaSource,
  at: Date = new Date()
): SweepMetaFile {
  const payload: SweepMetaFile = {
    lastSweepAt: at.toISOString(),
    lastSource: source,
  };
  writeSweepMeta(outDir, payload);
  return payload;
}

/** Clear lock and record successful sweep end. */
export function finishSweepRun(
  outDir: string,
  source: SweepMetaSource,
  at: Date = new Date()
): SweepMetaFile {
  return touchLastSweepAt(outDir, source, at);
}

export function tryAcquireSweepLock(
  outDir: string,
  holder: SweepMetaSource,
  now: Date = new Date()
): { acquired: boolean; reason?: string } {
  const existing = readSweepMeta(outDir);
  const lockUntilMs = existing?.sweepLockUntil
    ? Date.parse(existing.sweepLockUntil)
    : NaN;
  if (Number.isFinite(lockUntilMs) && lockUntilMs > now.getTime()) {
    return {
      acquired: false,
      reason: `lock held by ${existing?.sweepLockHolder ?? "?"} until ${existing?.sweepLockUntil}`,
    };
  }

  const payload: SweepMetaFile = {
    lastSweepAt: existing?.lastSweepAt ?? now.toISOString(),
    lastSource: existing?.lastSource ?? holder,
    sweepLockUntil: new Date(now.getTime() + SWEEP_LOCK_MS).toISOString(),
    sweepLockHolder: holder,
  };
  writeSweepMeta(outDir, payload);
  return { acquired: true };
}

/** Drop lock after a failed sweep without bumping lastSweepAt. */
export function abortSweepLock(outDir: string, holder: SweepMetaSource): void {
  const existing = readSweepMeta(outDir);
  if (!existing || existing.sweepLockHolder !== holder) return;
  const { sweepLockUntil: _u, sweepLockHolder: _h, ...rest } = existing;
  writeSweepMeta(outDir, rest);
}