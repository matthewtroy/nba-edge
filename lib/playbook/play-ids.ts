import type { PlaybookPlayId } from "./types.js";

/** Legacy P ids from pre-R playbook tags (one-time migration map). */
export const LEGACY_PLAYBOOK_P_TO_R: Record<string, PlaybookPlayId> = {
  P1: "R3",
  P2: "R2",
  P3: "R4",
  P4: "R6",
  P6: "R1",
  P7: "R7",
};

/** Ordered plays surfaced in backtest / injury reports (R13 is a leg rule, not a playbook play). */
export const REPORT_PLAYBOOK_IDS: PlaybookPlayId[] = ["R1", "R2", "R3", "R4", "R6", "R7"];

export const PLAYBOOK_PLAY_LABELS: Record<PlaybookPlayId, string> = {
  R1: "Starter replaced",
  R2: "Rebound pool",
  R3: "Usage",
  R4: "Ball-handler",
  R6: "Returning",
  R7: "Opponent",
};

export function normalizePlaybookPlayId(raw: string): PlaybookPlayId | null {
  const id = raw.trim();
  if (REPORT_PLAYBOOK_IDS.includes(id as PlaybookPlayId)) return id as PlaybookPlayId;
  const mapped = LEGACY_PLAYBOOK_P_TO_R[id];
  return mapped ?? null;
}

export function playbookPlayDisplay(play: PlaybookPlayId): string {
  return `${play} ${PLAYBOOK_PLAY_LABELS[play]}`;
}