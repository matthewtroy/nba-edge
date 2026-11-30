import type { InjuryEntry, SlateGame } from "./types.js";
import { nextSydneyPublishIsoBeforeSlate } from "./index-schedule.js";
import { injuryReportTimeFromPdfUrl } from "./injury-report-time.js";
import {
  fetchLatestInjuryPdf,
  parsePdfInjuries,
  type PdfFetchOutcome,
} from "../scripts/fetch/nba-pdf.js";
import { mergeOfficialInjuries } from "../scripts/espn-parse.js";

export function publishCutoffForSlate(slateYmd: string): string {
  return nextSydneyPublishIsoBeforeSlate(slateYmd);
}

export function slateTeamMaps(games: SlateGame[]): {
  slateByTeam: Map<string, string>;
  playerTeamLookup: Map<string, { teamId: string; teamName: string; playerId?: string }>;
} {
  const slateByTeam = new Map<string, string>();
  for (const g of games) {
    slateByTeam.set(g.homeTeamId, g.id);
    slateByTeam.set(g.awayTeamId, g.id);
  }
  return { slateByTeam, playerTeamLookup: new Map() };
}

export async function injuriesAtPublishCutoff(
  slateYmd: string,
  games: SlateGame[],
  fetchPdf: (cutoff: Date) => Promise<PdfFetchOutcome> = fetchLatestInjuryPdf
): Promise<InjuryEntry[]> {
  const cutoffIso = publishCutoffForSlate(slateYmd);
  const outcome = await fetchPdf(new Date(cutoffIso));
  if (!outcome.ok) return [];
  const reportTime = injuryReportTimeFromPdfUrl(outcome.result.url);
  const official = parsePdfInjuries(outcome.result.text).map((p) => ({
    name: p.name,
    status: p.status,
    updatedAt: reportTime ?? cutoffIso,
    reportTime: reportTime ?? undefined,
  }));
  const { slateByTeam, playerTeamLookup } = slateTeamMaps(games);
  return mergeOfficialInjuries([], official, slateByTeam, playerTeamLookup, {
    officialParsedOk: true,
  });
}