import type { SlateGame } from "./types.js";
import { OFFICIAL_PUBLISH_SYDNEY } from "./app-publish-time.js";
import {
  isFinalSlateGame,
  slateAllFinal,
  slateLastTipMs,
} from "./scout-slate-status.js";

const SYDNEY = "Australia/Sydney";
const FALLBACK_HOURS_AFTER_LAST_TIP = 3;

export type ScoutOpenReason = "last game final" | "last tip+3h";

export function sydneyWallParts(now: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
  };
}

function statusText(game: SlateGame): string {
  return (game.status ?? "").trim();
}

/** A blank status is the only case that may use last tip + 3h. */
export function slateStatusMissing(slate: SlateGame[]): boolean {
  return slate.length > 0 && slate.every((game) => !statusText(game));
}

export function scoutWindowOpenReason(priorSlate: SlateGame[]): ScoutOpenReason | null {
  if (!priorSlate.length) return null;
  if (slateAllFinal(priorSlate)) return "last game final";
  if (slateStatusMissing(priorSlate)) return "last tip+3h";
  return null;
}

function latestFinalAtMs(slate: SlateGame[]): number | null {
  const times = slate.map((g) => Date.parse(g.finalAt ?? "")).filter((t) => Number.isFinite(t));
  if (times.length !== slate.length || !times.length) return null;
  return Math.max(...times);
}

/**
 * Scout opens on the tick after the previous slate's last game is final.
 * When every game carries a final timestamp, that time is the open — not last
 * tip + 3h. Last tip + 3h remains the fallback when the board has no final.
 */
export function scoutWindowOpenAt(priorSlate: SlateGame[], _now = new Date()): Date {
  if (!priorSlate.length) return new Date("9999-12-31T00:00:00.000Z");
  if (slateAllFinal(priorSlate)) {
    const finalAt = latestFinalAtMs(priorSlate);
    if (finalAt != null) return new Date(finalAt);
    const lastTip = slateLastTipMs(priorSlate);
    if (lastTip != null) return new Date(lastTip);
  }
  if (!slateStatusMissing(priorSlate)) return new Date("9999-12-31T00:00:00.000Z");
  const lastTip = slateLastTipMs(priorSlate);
  if (lastTip == null) return new Date("9999-12-31T00:00:00.000Z");
  return new Date(lastTip + FALLBACK_HOURS_AFTER_LAST_TIP * 3_600_000);
}

/** Logged once the window is open because the last game is final. */
export function scoutSlateOpenedLog(priorSlate: SlateGame[], now: Date): string | null {
  if (!slateAllFinal(priorSlate) || !isScoutWindowOpen(now, priorSlate)) return null;
  const at = latestFinalAtMs(priorSlate) ?? slateLastTipMs(priorSlate) ?? now.getTime();
  return `scout: slate opened — last game final at ${new Date(at).toISOString()}`;
}

/**
 * Stamp final when a live board (ESPN post, already normalized, or NBA.com Final)
 * says the game is over. The open time is this observation when finalAt is missing.
 */
export function observeLiveFinals(
  prior: SlateGame[],
  live: Pick<SlateGame, "id" | "homeTeamId" | "awayTeamId" | "status" | "finalAt">[],
  now: Date
): SlateGame[] {
  return prior.map((game) => {
    const hit = live.find(
      (row) =>
        row.id === game.id ||
        (row.homeTeamId === game.homeTeamId && row.awayTeamId === game.awayTeamId)
    );
    if (!hit || !isFinalSlateGame(hit.status)) return game;
    return {
      ...game,
      status: "final",
      finalAt: hit.finalAt ?? game.finalAt ?? now.toISOString(),
    };
  });
}

/** Copy a live scoreboard status (ESPN, else NBA.com) onto the prior slate by id. */
export function overlayLiveStatus(prior: SlateGame[], live: SlateGame[]): SlateGame[] {
  if (!live.length) return prior;
  const byId = new Map(live.map((g) => [g.id, g]));
  return prior.map((g) => {
    const hit =
      byId.get(g.id) ??
      live.find((l) => l.homeTeamId === g.homeTeamId && l.awayTeamId === g.awayTeamId);
    if (!hit?.status) return g;
    return { ...g, status: hit.status, finalAt: hit.finalAt ?? g.finalAt };
  });
}

export function isScoutPastPublishCutoff(now: Date): boolean {
  const { hour, minute } = sydneyWallParts(now);
  return (
    hour > OFFICIAL_PUBLISH_SYDNEY.hour ||
    (hour === OFFICIAL_PUBLISH_SYDNEY.hour && minute >= OFFICIAL_PUBLISH_SYDNEY.minute)
  );
}

export function isScoutWindowOpen(now: Date, priorSlate: SlateGame[]): boolean {
  if (!priorSlate.length || isScoutPastPublishCutoff(now)) return false;
  const openAt = scoutWindowOpenAt(priorSlate, now);
  if (slateAllFinal(priorSlate)) {
    return now.getTime() >= openAt.getTime();
  }
  return now.getTime() >= openAt.getTime();
}

/** @deprecated use isScoutWindowOpen with prior slate games */
export function isScoutWindowSydney(now: Date, openAt: Date): boolean {
  if (isScoutPastPublishCutoff(now)) return false;
  return now.getTime() >= openAt.getTime();
}

/** @deprecated use scoutWindowOpenAt */
export function scoutWindowOpenAtSydney(now: Date, priorSlate?: SlateGame[]): Date {
  return scoutWindowOpenAt(priorSlate ?? [], now);
}

export function scoutWindowMinutesLeft(now: Date): number {
  const { hour, minute } = sydneyWallParts(now);
  const publishMins = OFFICIAL_PUBLISH_SYDNEY.hour * 60 + OFFICIAL_PUBLISH_SYDNEY.minute;
  const nowMins = hour * 60 + minute;
  return Math.max(0, publishMins - nowMins);
}

export { isFinalSlateGame };