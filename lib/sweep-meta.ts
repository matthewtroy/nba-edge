import fs from "fs";
import path from "path";

export const SWEEP_META_FILE = "sweep-meta.json";

export type SweepMetaSource = "injury-sweep" | "pipeline";

export interface SweepMetaFile {
  lastSweepAt: string;
  lastSource: SweepMetaSource;
}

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

/** Persist heartbeat for injury sweep / pipeline (data branch). */
export function touchLastSweepAt(
  outDir: string,
  source: SweepMetaSource,
  at: Date = new Date()
): SweepMetaFile {
  const payload: SweepMetaFile = {
    lastSweepAt: at.toISOString(),
    lastSource: source,
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(sweepMetaPath(outDir), `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
}