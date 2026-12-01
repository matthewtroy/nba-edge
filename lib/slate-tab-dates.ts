import type { DataIndexFile } from "./data-index.js";
import {
  nextSlateFolderDate,
  settledSlateTabLabel,
} from "./slate-tab-labels.js";
import { sydneyTipDate } from "./slate-today.js";
import {
  calendarTomorrowYmd,
  resolveViewerSlateSegment,
  viewerTimeZone,
} from "./viewer-slate.js";

export interface SlateTabDates {
  today: string;
  tomorrow: string | null;
  viewerTodayYmd: string;
  noGamesToday: boolean;
  settledTabLabel: string | null;
}

function distinctNextFolder(
  index: DataIndexFile,
  todayFolder: string,
  candidate: string | null | undefined
): string | null {
  if (candidate && candidate !== todayFolder) return candidate;
  const fromIndex = nextSlateFolderDate(index, todayFolder);
  if (fromIndex && fromIndex !== todayFolder) return fromIndex;
  const next = index.nextSlateDate;
  if (next && next !== todayFolder) return next;
  return null;
}

/** Distinct Sydney tip dates after `afterYmd` from index folders and forward game previews. */
function nbaGameDayCandidatesAfter(
  index: DataIndexFile,
  afterYmd: string
): string[] {
  const fromFolders = index.dates.map((d) => d.date).filter((d) => d > afterYmd);
  const fromGames = (index.games ?? [])
    .map((g) => sydneyTipDate(g.tipIso))
    .filter((d) => d > afterYmd);
  return [...new Set([...fromFolders, ...fromGames])].sort();
}

function fallbackNextCalendarDay(
  viewerTodayYmd: string,
  afterYmd: string,
  timeZone: string
): string {
  const base = afterYmd >= viewerTodayYmd ? afterYmd : viewerTodayYmd;
  return calendarTomorrowYmd(base, timeZone);
}

/** Whether the viewer may select this folder in DateSwitcher (folder need not exist on disk). */
export function slateTabDateAllowed(
  index: DataIndexFile,
  date: string,
  tabs: Pick<SlateTabDates, "today" | "tomorrow">
): boolean {
  if (index.dates.some((d) => d.date === date)) return true;
  if (date === index.nextSlateDate) return true;
  return date === tabs.today || date === tabs.tomorrow;
}

/** Viewer Today / next tab folder dates for DateSwitcher (independent of slate JSON on disk). */
export function resolveSlateTabDates(
  index: DataIndexFile,
  now = new Date(),
  timeZone = viewerTimeZone()
): SlateTabDates {
  const v = resolveViewerSlateSegment(index, now, timeZone);
  const tomorrowFromSegment = v.tomorrowFolder ?? index.tomorrowDate;
  const noGamesToday = v.todayFolder == null && index.dates.length > 0;
  const previousFolder = noGamesToday ? v.previousFolder : null;
  const todayResolved = v.todayFolder ?? previousFolder ?? index.todayDate;

  let tomorrowCandidate =
    (noGamesToday ? v.nextAfterViewerToday : null) ?? tomorrowFromSegment ?? null;
  if (tomorrowCandidate === todayResolved) tomorrowCandidate = null;

  let tomorrowResolved = distinctNextFolder(index, todayResolved, tomorrowCandidate);
  if (todayResolved && (!tomorrowResolved || tomorrowResolved === todayResolved)) {
    const fromSchedule = nbaGameDayCandidatesAfter(index, todayResolved)[0] ?? null;
    tomorrowResolved =
      fromSchedule && fromSchedule !== todayResolved
        ? fromSchedule
        : fallbackNextCalendarDay(v.viewerTodayYmd, todayResolved, timeZone);
  }

  return {
    today: todayResolved,
    tomorrow: tomorrowResolved,
    viewerTodayYmd: v.viewerTodayYmd,
    noGamesToday,
    settledTabLabel:
      noGamesToday && previousFolder
        ? settledSlateTabLabel(previousFolder, timeZone)
        : null,
  };
}