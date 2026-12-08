import type { InjuryEntry, InjuryStatus } from "./types.js";
import { notifyStatusRank } from "./notify-triggers.js";
import { playerLastName } from "./player-last-name.js";
import type { UnseenInjuryHighlight } from "./injuries-tab-seen.js";

export type InjuryUnseenTone = "downgrade" | "upgrade" | "neutral";

export function injuryUnseenChangeTone(
  fromStatus: InjuryStatus | undefined,
  toStatus: InjuryStatus
): InjuryUnseenTone {
  const prev = fromStatus;
  if (!prev || prev === toStatus) return "neutral";
  const p = notifyStatusRank(prev);
  const n = notifyStatusRank(toStatus);
  if (n > p) return "downgrade";
  if (n < p && p > 0) return "upgrade";
  return "neutral";
}

export function injuryUnseenBadgeLabel(h: UnseenInjuryHighlight): string {
  const who = playerLastName(h.injury.playerName);
  const to = h.injury.status;
  if (h.fromStatus && h.fromStatus !== to) {
    return `${who} · ${h.fromStatus} → ${to}`;
  }
  return `${who} · ${to}`;
}

export function injuryUnseenBadgeClass(tone: InjuryUnseenTone): string {
  if (tone === "downgrade") return "text-red-400/90 bg-red-500/15";
  if (tone === "upgrade") return "text-price-green/90 bg-price-green/15";
  return "text-white/70 bg-white/10";
}