import {
  SCOUT_API_CREDITS_FLOOR,
  SCOUT_MAX_PULLS_PER_SYDNEY_DAY,
  SCOUT_MONTHLY_CAP_CREDITS,
  pullSlotsForTargetSlate,
  type ScoutMetaFile,
} from "./scout-budget-ui.js";
import {
  SCOUT_SLOT_FIRST,
  nextScoutPullInstant,
  scoutPublishAtForTargetSlate,
} from "./scout-schedule.js";
import { scoutWindowOpenAt } from "./scout-window.js";
import type { SlateGame } from "./types.js";

const SYDNEY = "Australia/Sydney";

function formatSlateShortLabel(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00.000Z`);
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    day: "numeric",
    month: "short",
  }).format(d);
}

function formatSydneyHm(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "";
  const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value?.toLowerCase() ?? "";
  return `${hour}:${minute}${dayPeriod}`;
}

export type ScoutPipelineStatusInput = {
  targetSlateDate: string;
  meta: ScoutMetaFile;
  priorSlate: SlateGame[];
  now?: Date;
};

export function scoutPipelineStatusLine(input: ScoutPipelineStatusInput): string | null {
  const now = input.now ?? new Date();
  const { meta, targetSlateDate, priorSlate } = input;
  const label = formatSlateShortLabel(targetSlateDate);
  const slots = pullSlotsForTargetSlate(meta, targetSlateDate);
  const openInstant = meta.scoutOpenedAt
    ? new Date(meta.scoutOpenedAt)
    : priorSlate.length
      ? scoutWindowOpenAt(priorSlate, now)
      : null;
  const opened =
    openInstant && Number.isFinite(openInstant.getTime())
      ? formatSydneyHm(openInstant)
      : "—";
  const reason = meta.scoutOpenReason ? ` (${meta.scoutOpenReason})` : "";
  const publishAt = scoutPublishAtForTargetSlate(targetSlateDate, now);
  const windowOpenAt =
    priorSlate.length > 0 ? scoutWindowOpenAt(priorSlate, now) : publishAt;
  const next =
    priorSlate.length > 0
      ? nextScoutPullInstant(windowOpenAt, publishAt, slots, now)
      : null;
  const nextLabel = next
    ? `next ~${formatSydneyHm(next)}`
    : slots.length >= SCOUT_MAX_PULLS_PER_SYDNEY_DAY
      ? "next —"
      : slots.includes(SCOUT_SLOT_FIRST)
        ? "next —"
        : "next after props";
  return `Scouting ${label}: opened ${opened}${reason} · pulls ${slots.length}/${SCOUT_MAX_PULLS_PER_SYDNEY_DAY} · ${nextLabel}`;
}

/** Admin Home banner line for scout budget + global API floor. */
export function scoutBudgetAdminLine(
  meta: ScoutMetaFile | null | undefined,
  apiCreditsRemaining?: number
): string | null {
  if (!meta || meta.version !== 1) return null;
  const api = apiCreditsRemaining ?? meta.apiCreditsRemaining;
  const parts = [
    `Scout ${meta.creditsUsed}/${SCOUT_MONTHLY_CAP_CREDITS} credits this month`,
  ];
  if (api != null) {
    parts.push(`Odds API ${api} remaining (floor ${SCOUT_API_CREDITS_FLOOR})`);
  } else {
    parts.push(`Odds API remaining unknown (floor ${SCOUT_API_CREDITS_FLOOR})`);
  }
  if (meta.stopReason) {
    parts.push(`stopped: ${meta.stopReason}`);
  }
  return parts.join(" · ");
}