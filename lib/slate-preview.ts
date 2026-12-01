import type { DataIndexFile, DataIndexGamePreview } from "./data-index.js";
import { resolveSlateTabDates } from "./slate-tab-dates.js";
import type { SlateGame } from "./types.js";
import { viewerTimeZone } from "./viewer-slate.js";

export function slateGamesFromIndexPreviews(
  games: DataIndexGamePreview[] | undefined
): SlateGame[] {
  if (!games?.length) return [];
  return games.map((g) => ({
    id: g.id,
    startTime: g.tipIso,
    startTimeSydney: g.tipIso,
    homeTeam: g.home,
    awayTeam: g.away,
    homeTeamId: "",
    awayTeamId: "",
    homeB2B: false,
    awayB2B: false,
    status: g.status,
  }));
}

export function indexHasSlateFolder(index: DataIndexFile, date: string): boolean {
  return index.dates.some((d) => d.date === date);
}

export function isForwardPreviewSlate(
  index: DataIndexFile | null | undefined,
  selectedDate: string,
  slateEmpty: boolean,
  now = new Date(),
  timeZone = viewerTimeZone()
): boolean {
  if (!index || !selectedDate || !slateEmpty) return false;
  if (indexHasSlateFolder(index, selectedDate)) return false;
  if (selectedDate === index.nextSlateDate) return true;
  const tabs = resolveSlateTabDates(index, now, timeZone);
  return selectedDate === tabs.tomorrow || selectedDate === tabs.today;
}