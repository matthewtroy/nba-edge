import type { SlateGame } from "./types.js";
import { nextSydneyPublishIsoBeforeSlate } from "./index-schedule.js";
import { slateFirstTipStarted } from "./slate-started.js";
import { slateTipDateFromGames } from "./slate-today.js";

export function readExplicitPublishDate(): string | null {
  const raw = process.env.PIPELINE_PUBLISH_DATE?.trim();
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

/** Official card may publish: publish time reached (eve official slot) or explicit date, and first tip not started. */
export function slateOfficialPublishWindowOpen(
  slate: SlateGame[],
  now: Date,
  explicitPublishDate?: string | null
): boolean {
  const ymd = slateTipDateFromGames(slate);
  if (!ymd || !slate.length) return false;
  if (slateFirstTipStarted(slate, now)) return false;
  const explicit = explicitPublishDate ?? readExplicitPublishDate();
  if (explicit) return ymd === explicit;
  const publishAtMs = new Date(nextSydneyPublishIsoBeforeSlate(ymd)).getTime();
  return publishAtMs <= now.getTime();
}