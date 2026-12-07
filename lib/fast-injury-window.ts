import fs from "fs";
import path from "path";
import type { SlateGame } from "./types.js";
import { loadDataIndexFile } from "./index-guard.js";
import { loadOfficialCard } from "./official-card.js";
import { slateDataDir } from "./data-index.js";
import { loadSlateGamesFromData } from "./clv-pretip-slate.js";

const FAST_INJURY_CRON_MINUTES = [2, 17, 32, 47] as const;

export function fastInjuryCronMinuteMatches(now: Date): boolean {
  const utcMin = now.getUTCMinutes();
  return FAST_INJURY_CRON_MINUTES.some((m) => Math.abs(m - utcMin) <= 7);
}

function officialSlatePublished(dataRoot: string, slateDate: string): boolean {
  const card = loadOfficialCard(slateDataDir(dataRoot, slateDate));
  return Boolean(card?.publishedAt);
}

function lastTipMs(slate: SlateGame[]): number | null {
  let max: number | null = null;
  for (const g of slate) {
    const t = Date.parse(g.startTime);
    if (!Number.isFinite(t)) continue;
    if (max == null || t > max) max = t;
  }
  return max;
}

/**
 * Game day after official card publish until the last scheduled tip (inclusive buffer).
 */
export function fastInjuryWindowOpen(dataRoot: string, now: Date): {
  open: boolean;
  reason: string;
  slateDate?: string;
} {
  if (!fs.existsSync(dataRoot)) {
    return { open: false, reason: "no data root" };
  }
  const index = loadDataIndexFile(dataRoot);
  const officialDate =
    index?.dates?.find((d) => d.status === "official")?.date ??
    index?.dates?.find((d) => {
      const dir = slateDataDir(dataRoot, d.date);
      return loadOfficialCard(dir)?.publishedAt;
    })?.date;
  if (!officialDate) {
    return { open: false, reason: "no published official slate" };
  }
  if (!officialSlatePublished(dataRoot, officialDate)) {
    return { open: false, reason: `${officialDate} card not published` };
  }
  const slate =
    (() => {
      const p = path.join(slateDataDir(dataRoot, officialDate), "slate.json");
      if (!fs.existsSync(p)) return loadSlateGamesFromData(dataRoot, now);
      try {
        return JSON.parse(fs.readFileSync(p, "utf8")) as SlateGame[];
      } catch {
        return loadSlateGamesFromData(dataRoot, now);
      }
    })() ?? [];
  const lastTip = lastTipMs(slate);
  if (lastTip == null) {
    return { open: false, reason: "no slate games" };
  }
  if (now.getTime() > lastTip + 15 * 60_000) {
    return { open: false, reason: "after last tip" };
  }
  return { open: true, reason: "official slate in play", slateDate: officialDate };
}

/** Pipeline dispatcher: skip full model when fast injury window is active. */
export function postPublishInjuryOnlyDispatch(dataRoot: string, now: Date): boolean {
  if (!fastInjuryCronMinuteMatches(now)) return false;
  return fastInjuryWindowOpen(dataRoot, now).open;
}