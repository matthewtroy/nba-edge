import type { InjuryEntry, SlateGame } from "./types.js";
import {
  AWAITING_OFFICIAL_REPORT_FLAG,
  NOT_ON_OFFICIAL_REPORT_FLAG,
} from "./injury-admin-flags.js";
import { normalizePlayerName } from "./player-names.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import { slateTeamIds } from "./slate-today.js";

export { AWAITING_OFFICIAL_REPORT_FLAG } from "./injury-admin-flags.js";

export type OfficialGapReason =
  | "not_submitted"
  | "name_mismatch"
  | "wrong_slot"
  | "parse_gap";

export interface OfficialGapRow {
  playerName: string;
  playerId: string;
  teamName: string;
  status: string;
  reason: OfficialGapReason;
  detail: string;
  fixApplied?: string;
}

const LONG_TERM_ESPN_MS = 5 * 24 * 60 * 60 * 1000;

function expectedGameForTeam(teamId: string, slate: SlateGame[]): string | undefined {
  for (const g of slate) {
    if (g.homeTeamId === teamId || g.awayTeamId === teamId) return g.id;
  }
  return undefined;
}

export function classifyOfficialReportGap(
  row: InjuryEntry,
  slate: SlateGame[],
  officialNormalizedNames: Set<string>
): OfficialGapRow | null {
  const flags = row.adminFlags ?? [];
  if (!flags.includes(NOT_ON_OFFICIAL_REPORT_FLAG)) return null;
  if (row.source === "NBA Official") return null;

  const normalized = normalizePlayerName(row.playerName);
  if (officialNormalizedNames.has(normalized)) {
    return {
      playerName: row.playerName,
      playerId: row.playerId,
      teamName: row.teamName,
      status: row.status,
      reason: "name_mismatch",
      detail: "Present on parsed official list under compatible name",
      fixApplied: "Remove not-on-report flag when names align",
    };
  }

  const expectedGame = expectedGameForTeam(row.teamId, slate);
  if (expectedGame && row.gameId && row.gameId !== expectedGame) {
    return {
      playerName: row.playerName,
      playerId: row.playerId,
      teamName: row.teamName,
      status: row.status,
      reason: "wrong_slot",
      detail: `gameId ${row.gameId} ≠ slate game ${expectedGame} for ${row.teamName}`,
      fixApplied: `Set gameId → ${expectedGame}`,
    };
  }

  const firstMs = row.firstObservedAt ? Date.parse(row.firstObservedAt) : NaN;
  const recency = injuryEntryRecencyMs(row);
  const stale =
    Number.isFinite(firstMs) &&
    Number.isFinite(recency) &&
    recency - firstMs > LONG_TERM_ESPN_MS;
  if (stale || row.status === "Out") {
    return {
      playerName: row.playerName,
      playerId: row.playerId,
      teamName: row.teamName,
      status: row.status,
      reason: "not_submitted",
      detail: "ESPN-only; not on latest official PDF for this slate",
      fixApplied: `Replace flag with "${AWAITING_OFFICIAL_REPORT_FLAG}"`,
    };
  }

  return {
    playerName: row.playerName,
    playerId: row.playerId,
    teamName: row.teamName,
    status: row.status,
    reason: "parse_gap",
    detail: "Official PDF may omit slot or roster name variant",
    fixApplied: "Manual PDF / roster alias review",
  };
}

export function refineInjuryOfficialFlags(
  rows: InjuryEntry[],
  slate: SlateGame[],
  officialNormalizedNames: Set<string>
): InjuryEntry[] {
  const teamsOnSlate = slateTeamIds(slate);
  return rows.map((row) => {
    const flags = new Set(row.adminFlags ?? []);
    if (!flags.has(NOT_ON_OFFICIAL_REPORT_FLAG)) {
      const expected = expectedGameForTeam(row.teamId, slate);
      if (expected && row.gameId !== expected && teamsOnSlate.has(row.teamId)) {
        return { ...row, gameId: expected };
      }
      return row;
    }

    const normalized = normalizePlayerName(row.playerName);
    if (officialNormalizedNames.has(normalized)) {
      flags.delete(NOT_ON_OFFICIAL_REPORT_FLAG);
      return {
        ...row,
        adminFlags: flags.size ? [...flags] : undefined,
      };
    }

    let next = { ...row };
    const expected = expectedGameForTeam(row.teamId, slate);
    if (expected && row.gameId !== expected) {
      next = { ...next, gameId: expected };
    }

    flags.delete(NOT_ON_OFFICIAL_REPORT_FLAG);
    const gap = classifyOfficialReportGap(
      { ...next, adminFlags: [NOT_ON_OFFICIAL_REPORT_FLAG] },
      slate,
      officialNormalizedNames
    );
    if (gap?.reason === "not_submitted") {
      flags.add(AWAITING_OFFICIAL_REPORT_FLAG);
    } else if (gap?.reason !== "name_mismatch") {
      flags.add(NOT_ON_OFFICIAL_REPORT_FLAG);
    }

    return {
      ...next,
      adminFlags: flags.size ? [...flags] : undefined,
    };
  });
}

export function collectOfficialGaps(
  rows: InjuryEntry[],
  slate: SlateGame[],
  officialNormalizedNames: Set<string>
): OfficialGapRow[] {
  const out: OfficialGapRow[] = [];
  for (const row of rows) {
    const flags = row.adminFlags ?? [];
    if (
      !flags.includes(NOT_ON_OFFICIAL_REPORT_FLAG) &&
      !flags.includes(AWAITING_OFFICIAL_REPORT_FLAG)
    ) {
      continue;
    }
    const gap = classifyOfficialReportGap(row, slate, officialNormalizedNames);
    if (gap) out.push(gap);
  }
  return out.sort((a, b) => a.teamName.localeCompare(b.teamName) || a.playerName.localeCompare(b.playerName));
}

export function formatOfficialGapReportMarkdown(
  slateDate: string,
  gaps: OfficialGapRow[],
  fixNotes: string[] = []
): string {
  const lines = [
    `# Injuries official report gaps — ${slateDate}`,
    "",
    `| Player | Team | Status | Reason | Detail | Fix |`,
    `| --- | --- | --- | --- | --- | --- |`,
  ];
  for (const g of gaps) {
    lines.push(
      `| ${g.playerName} | ${g.teamName} | ${g.status} | ${g.reason} | ${g.detail} | ${g.fixApplied ?? ""} |`
    );
  }
  if (fixNotes.length) {
    lines.push("", "## Fixes applied in code", "");
    for (const n of fixNotes) lines.push(`- ${n}`);
  }
  return lines.join("\n");
}