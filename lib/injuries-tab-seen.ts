import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { standaloneInjuryBlocks, type InjuryTeamBlock } from "./injuries-standalone.js";
import { buildBeneficiaryRowsForInjury } from "./injury-beneficiary-board.js";
import { usageRedistributionForInjury } from "./absence-angle-engine.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import type { SlateGame } from "./types.js";

export const INJURIES_TAB_SEEN_STORAGE_KEY = "nba-edge-injuries-tab-seen-v1";

export interface InjuriesTabSeenSnapshot {
  scopeKey: string;
  savedAt: string;
  rows: Record<string, { status: InjuryEntry["status"]; statusChangedAt?: string }>;
  beneficiaries: string[];
}

export interface InjuryPanelBundle {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  injuriesAtTip?: InjuryEntry[];
  picks: PickLeg[];
}

export interface InjuryPanelContext {
  todayDate: string;
  tomorrowDate: string | null;
  today: InjuryPanelBundle;
  next: InjuryPanelBundle | null;
  now: Date;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  namesByPlayer: Map<string, string>;
  positionByPlayer: Map<string, string>;
}

export interface UnseenInjuryHighlight {
  injuryKey: string;
  injury: InjuryEntry;
  slateDate: string;
  atMs: number;
  statusChange: boolean;
  newBeneficiary: boolean;
  newlyListed: boolean;
  fromStatus?: InjuryEntry["status"];
}

export function injuryRowKey(inj: Pick<InjuryEntry, "playerId" | "gameId">): string {
  return `${inj.playerId}:${inj.gameId}`;
}

export function beneficiaryPairKey(injuryPlayerId: string, beneficiaryId: string): string {
  return `${injuryPlayerId}:${beneficiaryId}`;
}

export function injuriesTabScopeKey(todayDate: string, tomorrowDate: string | null): string {
  const next =
    tomorrowDate && tomorrowDate !== todayDate ? tomorrowDate : "";
  return `${todayDate}|${next}`;
}

export function readInjuriesTabSeenSnapshot(scopeKey: string): InjuriesTabSeenSnapshot | null {
  try {
    const raw = localStorage.getItem(INJURIES_TAB_SEEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InjuriesTabSeenSnapshot;
    if (parsed?.scopeKey !== scopeKey || typeof parsed.savedAt !== "string") return null;
    if (!parsed.rows || !Array.isArray(parsed.beneficiaries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeInjuriesTabSeenSnapshot(snapshot: InjuriesTabSeenSnapshot): void {
  try {
    localStorage.setItem(INJURIES_TAB_SEEN_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    /* ignore */
  }
}

function flattenedInjuries(ctx: InjuryPanelContext): InjuryEntry[] {
  const next = ctx.next?.injuries ?? [];
  return [...ctx.today.injuries, ...next];
}

function flattenedPicks(ctx: InjuryPanelContext): PickLeg[] {
  const next = ctx.next?.picks ?? [];
  return [...ctx.today.picks, ...next];
}

export function injuryBlocksForPanel(ctx: InjuryPanelContext): InjuryTeamBlock[] {
  return standaloneInjuryBlocks({
    today: {
      slate: ctx.today.slate,
      injuries: ctx.today.injuries,
      injuriesAtTip: ctx.today.injuriesAtTip,
    },
    next: ctx.next
      ? {
          slate: ctx.next.slate,
          injuries: ctx.next.injuries,
          injuriesAtTip: ctx.next.injuriesAtTip,
        }
      : null,
    now: ctx.now,
  });
}

function beneficiaryIdsForInjury(inj: InjuryEntry, ctx: InjuryPanelContext): string[] {
  if (
    inj.status !== "Out" &&
    inj.status !== "Doubtful" &&
    inj.status !== "Questionable"
  ) {
    return [];
  }
  const teamIds = ctx.teamPlayerIdsByTeam.get(inj.teamId) ?? [];
  const nameByPlayer = new Map(ctx.namesByPlayer);
  for (const pick of flattenedPicks(ctx)) {
    if (!nameByPlayer.has(pick.playerId)) nameByPlayer.set(pick.playerId, pick.playerName);
  }
  for (const row of flattenedInjuries(ctx)) {
    if (!nameByPlayer.has(row.playerId)) nameByPlayer.set(row.playerId, row.playerName);
  }
  const redistribution = usageRedistributionForInjury(inj, {
    injuries: flattenedInjuries(ctx),
    logsByPlayer: ctx.logsByPlayer,
    teamPlayerIds: teamIds,
    nameByPlayer,
    positionByPlayer: ctx.positionByPlayer,
  });
  if (redistribution?.beneficiaries?.length) {
    return redistribution.beneficiaries.map((b) => b.playerId);
  }
  return buildBeneficiaryRowsForInjury(inj, {
    injuries: flattenedInjuries(ctx),
    picks: flattenedPicks(ctx),
    logsByPlayer: ctx.logsByPlayer,
    teamPlayerIdsByTeam: ctx.teamPlayerIdsByTeam,
  }).map((row) => row.beneficiaryId);
}

export function buildInjuriesTabSeenSnapshot(
  scopeKey: string,
  ctx: InjuryPanelContext,
  savedAt: Date = ctx.now
): InjuriesTabSeenSnapshot {
  const rows: InjuriesTabSeenSnapshot["rows"] = {};
  const beneficiaries: string[] = [];
  const blocks = injuryBlocksForPanel(ctx);
  for (const block of blocks) {
    for (const inj of block.injuries) {
      const key = injuryRowKey(inj);
      rows[key] = { status: inj.status, statusChangedAt: inj.statusChangedAt };
      for (const benId of beneficiaryIdsForInjury(inj, ctx)) {
        beneficiaries.push(beneficiaryPairKey(inj.playerId, benId));
      }
    }
  }
  beneficiaries.sort();
  return {
    scopeKey,
    savedAt: savedAt.toISOString(),
    rows,
    beneficiaries,
  };
}

function injurySlateDate(inj: InjuryEntry, ctx: InjuryPanelContext): string {
  if (ctx.today.slate.some((g) => g.id === inj.gameId)) return ctx.todayDate;
  if (ctx.next?.slate.some((g) => g.id === inj.gameId)) {
    return ctx.tomorrowDate ?? ctx.todayDate;
  }
  return ctx.todayDate;
}

function injuryActivityMs(inj: InjuryEntry): number {
  if (inj.statusChangedAt) {
    const ms = Date.parse(inj.statusChangedAt);
    if (Number.isFinite(ms)) return ms;
  }
  return injuryEntryRecencyMs(inj);
}

export function unseenInjuryHighlights(
  snapshot: InjuriesTabSeenSnapshot | null,
  ctx: InjuryPanelContext
): UnseenInjuryHighlight[] {
  if (!snapshot) return [];
  const priorBeneficiaries = new Set(snapshot.beneficiaries);
  const out: UnseenInjuryHighlight[] = [];
  const blocks = injuryBlocksForPanel(ctx);
  for (const block of blocks) {
    for (const inj of block.injuries) {
      const key = injuryRowKey(inj);
      const prev = snapshot.rows[key];
      const newlyListed = !prev;
      const statusChange = !!(
        prev &&
        (prev.status !== inj.status ||
          (inj.statusChangedAt && inj.statusChangedAt !== prev.statusChangedAt))
      );
      const currentBeneficiaryKeys = beneficiaryIdsForInjury(inj, ctx).map((benId) =>
        beneficiaryPairKey(inj.playerId, benId)
      );
      const newBeneficiary = currentBeneficiaryKeys.some((k) => !priorBeneficiaries.has(k));
      if (!newlyListed && !statusChange && !newBeneficiary) continue;
      out.push({
        injuryKey: key,
        injury: inj,
        slateDate: injurySlateDate(inj, ctx),
        atMs: injuryActivityMs(inj),
        statusChange,
        newBeneficiary,
        newlyListed,
        fromStatus: prev?.status,
      });
    }
  }
  return out;
}

export function unseenInjuryCount(
  snapshot: InjuriesTabSeenSnapshot | null,
  ctx: InjuryPanelContext
): number {
  return unseenInjuryHighlights(snapshot, ctx).length;
}

export function markInjuriesTabSeen(scopeKey: string, ctx: InjuryPanelContext): void {
  writeInjuriesTabSeenSnapshot(buildInjuriesTabSeenSnapshot(scopeKey, ctx));
}