import type { InjuryEntry, SlateGame } from "./types.js";
import { publishCutoffForSlate } from "./historical-injury-backfill.js";
import { mergeOfficialInjuries } from "../scripts/espn-parse.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { slateUsEtGameDates } from "./official-injury-report.js";
import { priorEtYmd } from "./historical-injury-report-slots.js";
import {
  loadInjuryReportsForSlate,
  type HistoricalInjuryReportFile,
} from "./historical-injury-report-store.js";
import { readHistorySlate } from "./history-slate.js";
import { readJsonLocalOrBranch, tryFromDataBranch } from "./backtest-data-read.js";
import type { PickLeg } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import {
  alignInjuryEntriesToSlateRoster,
  slateByTeamId,
} from "./injury-roster-align.js";
import { readRostersFromDataBranch } from "./rosters-file.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import {
  loadSlateRosterIndex,
  playerTeamLookupFromSlateIndex,
} from "./historical-injury-roster-index.js";

export type OfficialPitInjurySnapshot = {
  injuries: InjuryEntry[];
  reportTime: string;
  url: string;
  outCount: number;
};

export function pickOfficialReportAtOrBefore(
  reports: HistoricalInjuryReportFile[],
  cutoffIso: string
): HistoricalInjuryReportFile | null {
  const cutoffMs = Date.parse(cutoffIso);
  if (!Number.isFinite(cutoffMs)) return null;
  let best: HistoricalInjuryReportFile | null = null;
  let bestMs = -1;
  for (const r of reports) {
    const ms = Date.parse(r.reportTime);
    if (!Number.isFinite(ms) || ms > cutoffMs) continue;
    if (ms >= bestMs) {
      bestMs = ms;
      best = r;
    }
  }
  return best;
}

function buildPlayerTeamLookup(
  dataRoot: string,
  slateYmd: string,
  games: SlateGame[],
  picks: PickLeg[] | null
): Map<string, { teamId: string; teamName: string; playerId?: string }> {
  const lookup = new Map<string, { teamId: string; teamName: string; playerId?: string }>();
  const teamNameToId = new Map<string, string>();
  for (const g of games) {
    teamNameToId.set(g.homeTeam, g.homeTeamId);
    teamNameToId.set(g.awayTeam, g.awayTeamId);
  }
  const slateIndex = playerTeamLookupFromSlateIndex(loadSlateRosterIndex(dataRoot, slateYmd), games);
  for (const [k, v] of slateIndex) lookup.set(k, v);

  for (const p of picks ?? []) {
    const teamId = teamNameToId.get(p.team) ?? "";
    if (!teamId) continue;
    lookup.set(normalizePlayerName(p.playerName), {
      teamId,
      teamName: p.team,
      playerId: p.playerId,
    });
  }
  const rosters = readRostersFromDataBranch(BACKTEST_REPO_ROOT);
  for (const row of rosters?.players ?? []) {
    const key = normalizePlayerName(row.name);
    if (!lookup.has(key)) {
      lookup.set(key, {
        teamId: row.teamId,
        teamName: row.teamName,
        playerId: row.playerId,
      });
    }
  }
  return lookup;
}

/** Official PDF rows at publish cutoff → slate-scoped InjuryEntry rows (Out/Doubtful only on report; not listed = active). */
export function injuriesFromOfficialReport(
  slateYmd: string,
  dataRoot: string,
  report: HistoricalInjuryReportFile,
  games: SlateGame[],
  picks: PickLeg[] | null
): InjuryEntry[] {
  const slateByTeam = slateByTeamId(games);
  const playerTeamLookup = buildPlayerTeamLookup(dataRoot, slateYmd, games, picks);
  const official = report.players.map((p) => ({
    name: p.name,
    status: p.status,
    updatedAt: report.reportTime,
    reportTime: report.reportTime,
  }));
  const merged = mergeOfficialInjuries([], official, slateByTeam, playerTeamLookup, {
    officialParsedOk: true,
  });
  return alignInjuryEntriesToSlateRoster(merged, games, readRostersFromDataBranch(BACKTEST_REPO_ROOT));
}

export function officialPitInjurySnapshot(
  dataRoot: string,
  slateYmd: string
): OfficialPitInjurySnapshot | null {
  const reports = loadInjuryReportsForSlate(dataRoot, slateYmd);
  if (!reports.length) return null;
  const cutoff = publishCutoffForSlate(slateYmd);
  const report = pickOfficialReportAtOrBefore(reports, cutoff);
  if (!report) return null;

  let games = readHistorySlate(dataRoot, slateYmd);
  if (!games?.length) {
    const branch = tryFromDataBranch(`public/data/history/${slateYmd}/slate.json`);
  if (branch) {
      try {
        games = JSON.parse(branch) as SlateGame[];
      } catch {
        games = null;
      }
    }
  }
  if (!games?.length) return null;

  let picks: PickLeg[] | null = null;
  try {
    picks = readJsonLocalOrBranch<PickLeg[]>(dataRoot, `public/data/${slateYmd}/picks.json`);
  } catch {
    picks = null;
  }

  const injuries = injuriesFromOfficialReport(slateYmd, dataRoot, report, games, picks);
  return {
    injuries,
    reportTime: report.reportTime,
    url: report.url,
    outCount: injuries.filter((i) => isOutOrDoubtful(i.status)).length,
  };
}

export function etGameDatesForSlateBackfill(slateYmd: string, games: SlateGame[]): string[] {
  const fromGames = slateUsEtGameDates(games);
  const extra = new Set<string>();
  for (const ymd of fromGames) {
    extra.add(ymd);
    extra.add(priorEtYmd(ymd));
  }
  return [...extra].sort();
}