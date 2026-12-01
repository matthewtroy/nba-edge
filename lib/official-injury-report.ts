import type { InjuryEntry, OfficialReportMeta, SlateGame } from "./types.js";
import { slateTeamIds } from "./slate-today.js";
import { normalizePlayerName } from "./player-names.js";
import { GAME_WITHIN_MS } from "./injury-stale-alert.js";
import { injuryReportTimeFromPdfUrl } from "./injury-report-time.js";
import { mergeOfficialInjuries } from "../scripts/espn-parse.js";

const ET = "America/New_York";

export function slateUsEtGameDates(games: SlateGame[]): string[] {
  const dates = new Set<string>();
  for (const g of games) {
    const ymd = new Date(g.startTime).toLocaleDateString("en-CA", { timeZone: ET });
    dates.add(ymd);
  }
  return [...dates].sort();
}

export type OfficialPdfRow = { name: string; status: string };

export function countRowsMatchedToSlate(
  official: OfficialPdfRow[],
  slate: SlateGame[],
  playerTeamLookup: Map<string, { teamId: string; teamName: string; playerId?: string }>
): number {
  const teams = slateTeamIds(slate);
  let n = 0;
  for (const o of official) {
    const t = playerTeamLookup.get(normalizePlayerName(o.name));
    if (t && teams.has(t.teamId)) n++;
  }
  return n;
}

export function officialReportUnappliedAdminLine(meta: OfficialReportMeta): string {
  return `Official injury report not applied: parsed ${meta.rowsParsed} rows, matched ${meta.rowsMatchedToSlate}`;
}

export function shouldWarnOfficialReportUnapplied(
  slate: SlateGame[],
  meta: OfficialReportMeta,
  now: Date
): boolean {
  if (!meta.rowsParsed || meta.rowsMatchedToSlate !== 0) return false;
  return slate.some((g) => {
    const t = Date.parse(g.startTime);
    return Number.isFinite(t) && t > now.getTime() && t - now.getTime() <= GAME_WITHIN_MS;
  });
}

export function mergeOfficialPdfIntoInjuries(input: {
  injuries: InjuryEntry[];
  officialRows: OfficialPdfRow[];
  slate: SlateGame[];
  slateByTeam: Map<string, string>;
  playerTeamLookup: Map<string, { teamId: string; teamName: string; playerId?: string }>;
  pdfUrl: string;
  fallbackReportTime?: string;
}): { injuries: InjuryEntry[]; officialReport: OfficialReportMeta } {
  const reportTime =
    injuryReportTimeFromPdfUrl(input.pdfUrl) ?? input.fallbackReportTime ?? new Date().toISOString();
  const official = input.officialRows.map((p) => ({
    ...p,
    updatedAt: reportTime,
    reportTime,
  }));
  const rowsMatchedToSlate = countRowsMatchedToSlate(
    input.officialRows,
    input.slate,
    input.playerTeamLookup
  );
  const injuries = mergeOfficialInjuries(
    input.injuries,
    official,
    input.slateByTeam,
    input.playerTeamLookup,
    { officialParsedOk: true, slate: input.slate }
  );
  const officialReport: OfficialReportMeta = {
    url: input.pdfUrl,
    reportTime,
    rowsParsed: input.officialRows.length,
    rowsMatchedToSlate,
  };
  return { injuries, officialReport };
}