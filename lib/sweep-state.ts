import fs from "fs";
import path from "path";

export interface SweepStateFile {
  version: 1;
  /** gameId → iso when pre-tip CLV re-check completed */
  clvRecheckedGames: Record<string, string>;
  clvCreditsUsedSession: number;
  updatedAt: string;
}

export const SWEEP_STATE_FILE = "sweep-state.json";

export function emptySweepState(now: Date): SweepStateFile {
  return {
    version: 1,
    clvRecheckedGames: {},
    clvCreditsUsedSession: 0,
    updatedAt: now.toISOString(),
  };
}

export function loadSweepState(dataRoot: string): SweepStateFile {
  const p = path.join(dataRoot, SWEEP_STATE_FILE);
  if (!fs.existsSync(p)) return emptySweepState(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as SweepStateFile;
    if (raw?.version === 1) return raw;
  } catch {
    /* corrupt */
  }
  return emptySweepState(new Date());
}

export function writeSweepState(dataRoot: string, state: SweepStateFile): void {
  state.updatedAt = new Date().toISOString();
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.writeFileSync(path.join(dataRoot, SWEEP_STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
}

export function markGameClvRechecked(
  state: SweepStateFile,
  gameId: string,
  at: Date,
  creditsUsed: number
): void {
  state.clvRecheckedGames[gameId] = at.toISOString();
  state.clvCreditsUsedSession += creditsUsed;
}

export function gameClvAlreadyRechecked(state: SweepStateFile, gameId: string): boolean {
  return Boolean(state.clvRecheckedGames[gameId]);
}