import fs from "fs";
import path from "path";

export interface ClvGamePassState {
  earlyAt?: string;
  finalAt?: string;
}

export interface SweepStateFile {
  version: 1;
  /** @deprecated use clvGamePasses — kept for older data-branch files */
  clvRecheckedGames: Record<string, string>;
  /** Per-game early (40–80m) and final (0–25m) CLV pull timestamps */
  clvGamePasses?: Record<string, ClvGamePassState>;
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

function migrateClvPasses(state: SweepStateFile): SweepStateFile {
  if (state.clvGamePasses) return state;
  const clvGamePasses: Record<string, ClvGamePassState> = {};
  for (const [gameId, iso] of Object.entries(state.clvRecheckedGames ?? {})) {
    if (iso) clvGamePasses[gameId] = { earlyAt: iso };
  }
  return { ...state, clvGamePasses };
}

export function loadSweepState(dataRoot: string): SweepStateFile {
  const p = path.join(dataRoot, SWEEP_STATE_FILE);
  if (!fs.existsSync(p)) return emptySweepState(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as SweepStateFile;
    if (raw?.version === 1) return migrateClvPasses(raw);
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

export type ClvRecheckPass = "early" | "final";

export function markGameClvRechecked(
  state: SweepStateFile,
  gameId: string,
  at: Date,
  creditsUsed: number,
  pass: ClvRecheckPass
): void {
  state.clvRecheckedGames[gameId] = at.toISOString();
  if (!state.clvGamePasses) state.clvGamePasses = {};
  const row = state.clvGamePasses[gameId] ?? {};
  if (pass === "final") row.finalAt = at.toISOString();
  else row.earlyAt = at.toISOString();
  state.clvGamePasses[gameId] = row;
  state.clvCreditsUsedSession += creditsUsed;
}

export function gameClvPassDone(
  state: SweepStateFile,
  gameId: string,
  pass: ClvRecheckPass
): boolean {
  const row = state.clvGamePasses?.[gameId];
  if (row) {
    if (pass === "final") return Boolean(row.finalAt);
    return Boolean(row.earlyAt);
  }
  if (pass === "early") return Boolean(state.clvRecheckedGames[gameId]);
  return false;
}

/** @deprecated use gameClvPassDone */
export function gameClvAlreadyRechecked(state: SweepStateFile, gameId: string): boolean {
  return gameClvPassDone(state, gameId, "early") && gameClvPassDone(state, gameId, "final");
}