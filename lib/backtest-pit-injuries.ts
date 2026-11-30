import { execFileSync } from "child_process";
import type { InjuryEntry } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { resolveDataGitRef } from "./restore-data-branch.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PickLeg } from "./types.js";
import { publishCutoffForSlate } from "./historical-injury-backfill.js";
import { officialPitInjurySnapshot } from "./historical-injury-report-pit.js";
import {
  alignInjuryEntriesToSlateRoster,
  rosterTeamMismatchCount,
} from "./injury-roster-align.js";
import {
  loadSlateRosterIndex,
  playerTeamLookupFromSlateIndex,
} from "./historical-injury-roster-index.js";
import { normalizePlayerName } from "./player-names.js";
import { readHistorySlate } from "./history-slate.js";
import { readRostersFromDataBranch } from "./rosters-file.js";
import { tryFromDataBranch } from "./backtest-data-read.js";
import type { SlateGame } from "./types.js";

export type InjurySnapshotSource = "injuries.json" | "official-report";

export type PlaybookInjuryCoverageRow = {
  slateDate: string;
  skipped: boolean;
  skipReason?: string;
  officialCardPublishCommit?: string;
  injurySnapshotCommit?: string;
  injurySnapshotAt?: string;
  injurySnapshotSource?: InjurySnapshotSource;
  officialReportTime?: string;
  officialReportUrl?: string;
  outCount?: number;
  taggedByPlay?: Partial<Record<PlaybookPlayId, number>>;
};

export type PitInjurySnapshot =
  | {
      ok: true;
      officialCardPublishCommit?: string;
      snapshotCommit?: string;
      snapshotAt: string;
      snapshotSource: InjurySnapshotSource;
      officialReportTime?: string;
      officialReportUrl?: string;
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

function loadSlateGames(dataRoot: string, slateDate: string): SlateGame[] | null {
  let games = readHistorySlate(dataRoot, slateDate);
  if (games?.length) return games;
  const branch = tryFromDataBranch(`public/data/history/${slateDate}/slate.json`);
  if (!branch) return null;
  try {
    return JSON.parse(branch) as SlateGame[];
  } catch {
    return null;
  }
}

function prepareInjuriesForPit(
  injuries: InjuryEntry[],
  games: SlateGame[] | null
): InjuryEntry[] {
  if (!games?.length) return injuries;
  return alignInjuryEntriesToSlateRoster(
    injuries,
    games,
    readRostersFromDataBranch(BACKTEST_REPO_ROOT)
  );
}

function injuriesMismatchWithSlateRoster(
  injuries: InjuryEntry[],
  dataRoot: string,
  slateDate: string,
  games: SlateGame[] | null
): boolean {
  if (!games?.length) return rosterTeamMismatchCount(injuries, null) >= 4;
  const idx = loadSlateRosterIndex(dataRoot, slateDate);
  if (!idx) return rosterTeamMismatchCount(injuries, null) >= 4;
  const lookup = playerTeamLookupFromSlateIndex(idx, games);
  let bad = 0;
  for (const inj of injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const row = lookup.get(normalizePlayerName(inj.playerName));
    if (!row?.teamId || !inj.teamId) continue;
    if (row.teamId !== inj.teamId) bad += 1;
  }
  return bad >= 3;
}

/** Point-in-time injuries: prefer injuries.json at/before official-card publish, else official report at publish cutoff. */
export function pitInjurySnapshotForSlate(
  rootDir: string,
  slateDate: string,
  dataRef?: string | null,
  dataRoot = `${rootDir}/public/data`
): PitInjurySnapshot {
  const ref = dataRef ?? resolveDataGitRef(rootDir);
  if (!ref) return { ok: false, reason: "no data branch ref" };

  const games = loadSlateGames(dataRoot, slateDate);
  const publish = officialCardPublishCommit(rootDir, ref, slateDate);
  const cutoffIso = publishCutoffForSlate(slateDate);
  const official = officialPitInjurySnapshot(dataRoot, slateDate);

  let gitInjuries: InjuryEntry[] | null = null;
  let snapshotCommit = "";
  let snapshotAt = cutoffIso;
  let publishCommit: string | undefined;

  if (publish) {
    publishCommit = publish;
    const snapshot = injuriesSnapshotCommitAtOrBefore(rootDir, publish, slateDate);
    if (snapshot) {
      snapshotCommit = snapshot;
      gitInjuries = loadInjuriesAtDataCommit(rootDir, snapshot, slateDate);
      snapshotAt =
        gitOneLine(rootDir, ["log", "-1", "--format=%ci", snapshot]) ?? cutoffIso;
    }
  } else if (pathExistsOnRef(rootDir, ref, injuriesRelPath(slateDate))) {
    const snapshot = gitOneLine(rootDir, [
      "log",
      ref,
      "-1",
      "--format=%H",
      `--before=${cutoffIso}`,
      "--",
      injuriesRelPath(slateDate),
    ]);
    if (snapshot) {
      snapshotCommit = snapshot;
      gitInjuries = loadInjuriesAtDataCommit(rootDir, snapshot, slateDate);
      snapshotAt =
        gitOneLine(rootDir, ["log", "-1", "--format=%ci", snapshot]) ?? cutoffIso;
    }
  }

  const preppedGit =
    gitInjuries != null ? prepareInjuriesForPit(gitInjuries, games) : null;
  const gitOut = preppedGit ? countOutOrDoubtful(preppedGit) : 0;
  const preferOfficial =
    official != null &&
    (preppedGit == null ||
      injuriesMismatchWithSlateRoster(preppedGit, dataRoot, slateDate, games) ||
      gitOut >= 55);

  if (preppedGit && !preferOfficial) {
    return {
      ok: true,
      officialCardPublishCommit: publishCommit,
      snapshotCommit,
      snapshotAt,
      snapshotSource: "injuries.json",
      injuries: preppedGit,
      outCount: countOutOrDoubtful(preppedGit),
    };
  }

  if (official) {
    return {
      ok: true,
      officialCardPublishCommit: publishCommit,
      snapshotAt: official.reportTime,
      snapshotSource: "official-report",
      officialReportTime: official.reportTime,
      officialReportUrl: official.url,
      injuries: official.injuries,
      outCount: official.outCount,
    };
  }

  if (preppedGit) {
    return {
      ok: true,
      officialCardPublishCommit: publishCommit,
      snapshotCommit,
      snapshotAt,
      snapshotSource: "injuries.json",
      injuries: preppedGit,
      outCount: countOutOrDoubtful(preppedGit),
    };
  }

  return {
    ok: false,
    reason: publish
      ? "no injuries.json at or before official-card publish and no official injury report"
      : "no PIT injury snapshot (injuries.json or official report at publish cutoff)",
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
    injurySnapshotSource: pit.snapshotSource,
    officialReportTime: pit.officialReportTime,
    officialReportUrl: pit.officialReportUrl,
    outCount: pit.outCount,
    taggedByPlay: picks ? taggedLegCountsByPlay(picks) : undefined,
  };
}