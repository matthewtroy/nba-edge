import { execFileSync } from "child_process";
import type { InjuryEntry } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { resolveDataGitRef } from "./restore-data-branch.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PickLeg } from "./types.js";

export type PlaybookInjuryCoverageRow = {
  slateDate: string;
  skipped: boolean;
  skipReason?: string;
  officialCardPublishCommit?: string;
  injurySnapshotCommit?: string;
  injurySnapshotAt?: string;
  outCount?: number;
  taggedByPlay?: Partial<Record<PlaybookPlayId, number>>;
};

export type PitInjurySnapshot =
  | {
      ok: true;
      officialCardPublishCommit: string;
      snapshotCommit: string;
      snapshotAt: string;
      injuries: InjuryEntry[];
      outCount: number;
    }
  | { ok: false; reason: string };

function gitOneLine(rootDir: string, args: string[]): string | null {
  try {
    const out = execFileSync("git", args, {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const line = out.trim().split("\n")[0]?.trim();
    return line || null;
  } catch {
    return null;
  }
}

function pathExistsOnRef(rootDir: string, dataRef: string, relPath: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${dataRef}:${relPath}`], {
      cwd: rootDir,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

export function officialCardRelPath(slateDate: string): string {
  return `public/data/${slateDate}/official-card.json`;
}

export function injuriesRelPath(slateDate: string): string {
  return `public/data/${slateDate}/injuries.json`;
}

export function officialCardPublishCommit(
  rootDir: string,
  dataRef: string,
  slateDate: string
): string | null {
  const rel = officialCardRelPath(slateDate);
  if (!pathExistsOnRef(rootDir, dataRef, rel)) return null;
  return gitOneLine(rootDir, ["log", dataRef, "-1", "--format=%H", "--", rel]);
}

export function injuriesSnapshotCommitAtOrBefore(
  rootDir: string,
  publishCommit: string,
  slateDate: string
): string | null {
  const rel = injuriesRelPath(slateDate);
  return gitOneLine(rootDir, ["rev-list", "-1", publishCommit, "--", rel]);
}

export function loadInjuriesAtDataCommit(
  rootDir: string,
  commit: string,
  slateDate: string
): InjuryEntry[] | null {
  const rel = injuriesRelPath(slateDate);
  try {
    const raw = execFileSync("git", ["show", `${commit}:${rel}`], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed as InjuryEntry[];
  } catch {
    return null;
  }
}

export function countOutOrDoubtful(injuries: InjuryEntry[]): number {
  return injuries.filter((i) => isOutOrDoubtful(i.status)).length;
}

/** Point-in-time injuries: last data-branch commit touching injuries.json at or before official-card publish. */
export function pitInjurySnapshotForSlate(
  rootDir: string,
  slateDate: string,
  dataRef?: string | null
): PitInjurySnapshot {
  const ref = dataRef ?? resolveDataGitRef(rootDir);
  if (!ref) return { ok: false, reason: "no data branch ref" };

  const publish = officialCardPublishCommit(rootDir, ref, slateDate);
  if (!publish) {
    return { ok: false, reason: "no official-card publish commit on data branch" };
  }

  const snapshot = injuriesSnapshotCommitAtOrBefore(rootDir, publish, slateDate);
  if (!snapshot) {
    return { ok: false, reason: "no injuries.json at or before official-card publish" };
  }

  const injuries = loadInjuriesAtDataCommit(rootDir, snapshot, slateDate);
  if (!injuries) {
    return { ok: false, reason: "injuries snapshot unreadable" };
  }

  const snapshotAt =
    gitOneLine(rootDir, ["log", "-1", "--format=%ci", snapshot]) ?? publish;

  return {
    ok: true,
    officialCardPublishCommit: publish,
    snapshotCommit: snapshot,
    snapshotAt,
    injuries,
    outCount: countOutOrDoubtful(injuries),
  };
}

export function pitInjurySnapshotForSlateFromRepo(slateDate: string): PitInjurySnapshot {
  return pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, slateDate);
}

export function taggedLegCountsByPlay(picks: PickLeg[]): Partial<Record<PlaybookPlayId, number>> {
  const out: Partial<Record<PlaybookPlayId, number>> = {};
  for (const p of picks) {
    const play = playbookPlayFromLeg(p) as PlaybookPlayId | null;
    if (!play) continue;
    out[play] = (out[play] ?? 0) + 1;
  }
  return out;
}

export function coverageRowFromSnapshot(
  slateDate: string,
  pit: PitInjurySnapshot,
  picks?: PickLeg[]
): PlaybookInjuryCoverageRow {
  if (!pit.ok) {
    return { slateDate, skipped: true, skipReason: pit.reason };
  }
  return {
    slateDate,
    skipped: false,
    officialCardPublishCommit: pit.officialCardPublishCommit,
    injurySnapshotCommit: pit.snapshotCommit,
    injurySnapshotAt: pit.snapshotAt,
    outCount: pit.outCount,
    taggedByPlay: picks ? taggedLegCountsByPlay(picks) : undefined,
  };
}