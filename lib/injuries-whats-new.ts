import type { InjuryEntry, InjuryStatus } from "./types.js";
import { buildBeneficiaryRowsForInjury } from "./injury-beneficiary-board.js";
import { usageRedistributionForInjury } from "./absence-angle-engine.js";
import { playerLastName } from "./player-last-name.js";
import { notifyStatusRank } from "./notify-triggers.js";
import type { InjuryPanelContext, UnseenInjuryHighlight } from "./injuries-tab-seen.js";
import { injuryRowKey } from "./injuries-tab-seen.js";

export type InjuryWhatsNewTone = "downgrade" | "upgrade" | "new" | "neutral";

export interface InjuryWhatsNewItem {
  injuryKey: string;
  slateDate: string;
  atMs: number;
  primaryLine: string;
  beneficiarySubline?: string;
  tone: InjuryWhatsNewTone;
}

export function injuryShortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1]! : parts[0]!;
}

export function injuryStatusChangeTone(
  fromStatus: InjuryStatus | undefined,
  toStatus: InjuryStatus,
  newlyListed: boolean
): InjuryWhatsNewTone {
  if (newlyListed) return "new";
  const prev = fromStatus;
  const p = notifyStatusRank(prev);
  const n = notifyStatusRank(toStatus);
  if (n > p) return "downgrade";
  if (n < p && p > 0) return "upgrade";
  return "neutral";
}

function topBeneficiarySubline(inj: InjuryEntry, ctx: InjuryPanelContext): string | null {
  const teamIds = ctx.teamPlayerIdsByTeam.get(inj.teamId) ?? [];
  const nameByPlayer = new Map(ctx.namesByPlayer);
  for (const pick of [...ctx.today.picks, ...(ctx.next?.picks ?? [])]) {
    if (!nameByPlayer.has(pick.playerId)) nameByPlayer.set(pick.playerId, pick.playerName);
  }
  for (const row of [...ctx.today.injuries, ...(ctx.next?.injuries ?? [])]) {
    if (!nameByPlayer.has(row.playerId)) nameByPlayer.set(row.playerId, row.playerName);
  }
  const redistribution = usageRedistributionForInjury(inj, {
    injuries: [...ctx.today.injuries, ...(ctx.next?.injuries ?? [])],
    logsByPlayer: ctx.logsByPlayer,
    teamPlayerIds: teamIds,
    nameByPlayer,
    positionByPlayer: ctx.positionByPlayer,
  });
  const engine = redistribution?.beneficiaries?.[0];
  if (engine) {
    const lifts: string[] = [];
    if (engine.ptsLift >= 1) lifts.push(`+${Math.round(engine.ptsLift)} pts`);
    else if (engine.rebLift >= 1) lifts.push(`+${Math.round(engine.rebLift)} reb`);
    else if (engine.astLift >= 1) lifts.push(`+${Math.round(engine.astLift)} ast`);
    else if (engine.minutesLift >= 1.5) lifts.push(`+${Math.round(engine.minutesLift)} min`);
    if (!lifts.length) return null;
    return `${playerLastName(engine.playerName)}: ${lifts.join(", ")}`;
  }
  const measured = buildBeneficiaryRowsForInjury(inj, {
    injuries: [...ctx.today.injuries, ...(ctx.next?.injuries ?? [])],
    picks: [...ctx.today.picks, ...(ctx.next?.picks ?? [])],
    logsByPlayer: ctx.logsByPlayer,
    teamPlayerIdsByTeam: ctx.teamPlayerIdsByTeam,
  })[0];
  if (!measured) return null;
  if (measured.risingStats.length) {
    return `${playerLastName(measured.beneficiaryName)}: ${measured.risingStats.slice(0, 2).join(", ")}`;
  }
  return null;
}

export function formatWhatsNewClock(
  atMs: number,
  timeZone: string,
  locale = "en-AU"
): string {
  return new Date(atMs).toLocaleString(locale, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function primaryWhatsNewText(h: UnseenInjuryHighlight): string {
  const who = injuryShortName(h.injury.playerName);
  const status = h.injury.status;
  if (h.newlyListed) return `New: ${who} ${status}`;
  if (h.statusChange && h.fromStatus) {
    const tone = injuryStatusChangeTone(h.fromStatus, status, false);
    if (tone === "downgrade") return `${who} downgraded to ${status}`;
    if (tone === "upgrade") return `${who} upgraded to ${status}`;
    return `${who} ${h.fromStatus} → ${status}`;
  }
  if (h.statusChange) return `${who} now ${status}`;
  return `${who} · beneficiary update`;
}

export function injuryWhatsNewItems(
  highlights: UnseenInjuryHighlight[],
  ctx: InjuryPanelContext,
  timeZone: string
): InjuryWhatsNewItem[] {
  const sorted = [...highlights].sort((a, b) => b.atMs - a.atMs);
  return sorted.map((h) => {
    const tone = injuryStatusChangeTone(h.fromStatus, h.injury.status, h.newlyListed);
    const clock = formatWhatsNewClock(h.atMs, timeZone);
    const primaryLine = `${primaryWhatsNewText(h)} · ${clock}`;
    const showBen =
      tone === "downgrade" ||
      (h.newBeneficiary && (h.injury.status === "Out" || h.injury.status === "Doubtful"));
    const beneficiarySubline =
      showBen && !h.newlyListed ? topBeneficiarySubline(h.injury, ctx) ?? undefined : undefined;
    return {
      injuryKey: h.injuryKey || injuryRowKey(h.injury),
      slateDate: h.slateDate,
      atMs: h.atMs,
      primaryLine,
      beneficiarySubline,
      tone,
    };
  });
}