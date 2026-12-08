import type { InjuryEntry, SlateGame } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import { slateTeamIds } from "./slate-today.js";

/** Players with a non-healthy status who are absent from the latest parsed official report → Available. */
export function clearInjuriesAbsentFromOfficialReport(input: {
  injuries: InjuryEntry[];
  officialNormalizedNames: Set<string>;
  slate: SlateGame[];
  reportTime: string;
  officialParsedOk: boolean;
}): InjuryEntry[] {
  if (!input.officialParsedOk) return input.injuries;
  if (!input.officialNormalizedNames.size) return input.injuries;

  const teamIds = slateTeamIds(input.slate);
  return input.injuries.map((row) => {
    if (!teamIds.has(row.teamId)) return row;
    if (row.status === "Available") return row;
    if (input.officialNormalizedNames.has(normalizePlayerName(row.playerName))) {
      return row;
    }
    return {
      ...row,
      status: "Available" as const,
      source: "NBA Official",
      updatedAt: input.reportTime,
      reportTime: input.reportTime,
      adminFlags: undefined,
    };
  });
}

export function officialNormalizedNamesFromRows(
  rows: { name: string }[]
): Set<string> {
  const names = new Set<string>();
  for (const row of rows) {
    names.add(normalizePlayerName(row.name));
  }
  return names;
}