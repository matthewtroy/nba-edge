import type { InjuryEntry, MultiBet, PickLeg, PlayerGameLog } from "./types.js";
import { NOTIFY_TYPES, type NotifyTypeId } from "./notify-events.js";
import { displayPlayerName } from "./player-names.js";
import { projectedMinutes } from "./baseline.js";
import { isMeaningfulRotation } from "./rotation.js";
import {
  isQualifyingMainPlayAngleLeg,
  mainPlayAbsenceLiftFromLeg,
} from "./main-play-angle-lift.js";
import { injuriesByPlayerId } from "./player-eligibility.js";

export type NotifyPushPayload = {
  typeId: NotifyTypeId;
  title: string;
  body: string;
  tag: string;
  dedupKey: string;
  url: string;
};

export function notifyStatusRank(status: string | undefined): number {
  if (status === "Out") return 4;
  if (status === "Doubtful") return 3;
  if (status === "Questionable") return 2;
  if (status === "Probable") return 1;
  return 0;
}

export function isInjuryDowngradeEvent(prev: string | undefined, next: string): boolean {
  const p = notifyStatusRank(prev);
  const n = notifyStatusRank(next);
  if (n < 2) return false;
  if (p === 0) return true;
  if (prev === "Questionable" && next === "Out") return true;
  return false;
}

export function isRotationInjury(
  inj: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>
): boolean {
  const logs = logsByPlayer.get(inj.playerId) ?? [];
  if (isMeaningfulRotation(logs)) return true;
  return projectedMinutes(logs) >= 15;
}

function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1]! : parts[0]!;
}

function statLabel(stat: string): string {
  if (stat === "threes") return "3pm";
  return stat;
}

function formatLegRung(leg: PickLeg): string {
  if (leg.market === "dd") return "DD";
  if (leg.market === "td") return "TD";
  const m = leg.market === "3pm" ? "3pm" : leg.market;
  return `${leg.line}+ ${m}`;
}

function bestPricedLegForPlayer(
  playerId: string,
  picks: PickLeg[],
  min = 1.01,
  max = 99
): PickLeg | null {
  let best: PickLeg | null = null;
  let bestPrice = 0;
  for (const leg of picks) {
    if (leg.playerId !== playerId) continue;
    const price = leg.bestPrice ?? 0;
    if (price < min || price > max) continue;
    if (price > bestPrice) {
      bestPrice = price;
      best = leg;
    }
  }
  return best;
}

function formatBeneficiaryEffects(
  inj: InjuryEntry,
  picks: PickLeg[],
  sampleGames: number
): string | null {
  const effects = (inj.teammateEffects ?? []).filter((e) => e.delta > 0);
  if (!effects.length) return null;
  const byPlayer = new Map<string, typeof effects>();
  for (const e of effects) {
    const arr = byPlayer.get(e.playerId) ?? [];
    arr.push(e);
    byPlayer.set(e.playerId, arr);
  }
  const ranked = [...byPlayer.entries()].sort((a, b) => {
    const sa = a[1].reduce((s, x) => s + x.delta, 0);
    const sb = b[1].reduce((s, x) => s + x.delta, 0);
    return sb - sa;
  });
  const top = ranked[0];
  if (!top) return null;
  const [pid, rows] = top;
  const name = shortName(rows[0]?.playerName ?? pid);
  const statBits = rows
    .slice(0, 3)
    .map((r) => `+${r.delta} ${statLabel(r.stat)}`)
    .join(", ");
  const games = sampleGames > 0 ? sampleGames : 4;
  const best = bestPricedLegForPlayer(pid, picks);
  let tail = "";
  if (best) {
    const price = best.bestPrice ?? 0;
    const bookie = best.bestBookie ?? "book";
    tail = `. Best: ${name} ${formatLegRung(best)} $${price.toFixed(2)} ${bookie}`;
  }
  return `${name} ${statBits} (${games} games)${tail}`;
}

export function buildInjuryDowngradePushes(input: {
  slateDate: string;
  priorByPlayer: Record<string, string>;
  current: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): NotifyPushPayload[] {
  const out: NotifyPushPayload[] = [];
  for (const inj of input.current) {
    const prev = input.priorByPlayer[inj.playerId];
    if (!isInjuryDowngradeEvent(prev, inj.status)) continue;
    if (!isRotationInjury(inj, input.logsByPlayer)) continue;
    const ben = formatBeneficiaryEffects(
      inj,
      input.picks,
      input.picks.find((p) =>
        (inj.teammateEffects ?? []).some((e) => e.playerId === p.playerId)
      )?.withoutSampleGames ?? 0
    );
    if (!ben) continue;
    const title = shortName(inj.playerName);
    const body = `${title} ${inj.status.toUpperCase()} → ${ben}`;
    const dedupKey = `inj-down-${input.slateDate}-${inj.playerId}-${inj.status}`;
    out.push({
      typeId: NOTIFY_TYPES.INJURY_DOWNGRADE,
      title: "Injury downgrade",
      body,
      tag: dedupKey,
      dedupKey,
      url: "/nba-edge/?tab=injuries",
    });
  }
  return out;
}

function absenceLabelFromLeg(leg: PickLeg, injuries: InjuryEntry[]): string | null {
  for (const inj of injuries) {
    if (!isOutOrDoubtfulForAbsence(inj.status)) continue;
    const last = shortName(inj.playerName);
    for (const r of leg.reasons ?? []) {
      const text = r.text ?? "";
      if (text.toLowerCase().includes(last.toLowerCase()) && /out/i.test(text)) {
        return `${last} out`;
      }
    }
  }
  const lift = mainPlayAbsenceLiftFromLeg(leg);
  if (lift) {
    for (const inj of injuries) {
      if (inj.teamName !== leg.team) continue;
      if (!isOutOrDoubtfulForAbsence(inj.status)) continue;
      return `${shortName(inj.playerName)} out`;
    }
  }
  return null;
}

function isOutOrDoubtfulForAbsence(status: string): boolean {
  return status === "Out" || status === "Doubtful" || status === "Questionable";
}

export function buildNewAnglePushes(input: {
  slateDate: string;
  picks: PickLeg[];
  injuries: InjuryEntry[];
  seenLegIds: Set<string>;
}): { pushes: NotifyPushPayload[]; newSeen: string[] } {
  const pushes: NotifyPushPayload[] = [];
  const newSeen: string[] = [];
  for (const leg of input.picks) {
    if (input.seenLegIds.has(leg.id)) continue;
    if (!isQualifyingMainPlayAngleLeg(leg)) continue;
    const price = leg.bestPrice ?? leg.takeAt ?? 0;
    if (price < 1.5 || price > 4) continue;
    if (!(leg.bestPrice && leg.bestPrice > 1)) continue;
    const absence = absenceLabelFromLeg(leg, input.injuries);
    const player = shortName(leg.playerName);
    const rung = formatLegRung(leg).replace("+ ", "+ ");
    const bookie = leg.bestBookie ?? "book";
    const body = `New angle: ${player} ${rung} $${price.toFixed(2)} ${bookie}${
      absence ? ` (${absence})` : ""
    }`;
    const dedupKey = `angle-${input.slateDate}-${leg.id}`;
    pushes.push({
      typeId: NOTIFY_TYPES.NEW_STRONG_ANGLE,
      title: "New angle",
      body,
      tag: dedupKey,
      dedupKey,
      url: "/nba-edge/?tab=picks",
    });
    newSeen.push(leg.id);
  }
  return { pushes, newSeen };
}

function injuryStatusLabel(status: string): string {
  return displayPlayerName(status);
}

function findAbsenceInjuriesForLeg(leg: PickLeg, injuries: InjuryEntry[]): InjuryEntry[] {
  const hits: InjuryEntry[] = [];
  for (const inj of injuries) {
    const last = inj.playerName.split(" ").pop()!;
    for (const r of leg.reasons ?? []) {
      if ((r.text ?? "").toLowerCase().includes(last.toLowerCase())) {
        hits.push(inj);
        break;
      }
    }
  }
  return hits;
}

export function buildCardAlertPushes(input: {
  slateDate: string;
  locked: InjuryEntry[];
  current: InjuryEntry[];
  cardLegs: PickLeg[];
}): NotifyPushPayload[] {
  const lockedMap = injuriesByPlayerId(input.locked);
  const currentMap = injuriesByPlayerId(input.current);
  const out: NotifyPushPayload[] = [];
  for (const leg of input.cardLegs) {
    const player = shortName(leg.playerName);
    const rung = formatLegRung(leg);
    const curPlayer = currentMap.get(leg.playerId);
    const lockedPlayer = lockedMap.get(leg.playerId);
    if (
      curPlayer &&
      lockedPlayer &&
      notifyStatusRank(curPlayer.status) > notifyStatusRank(lockedPlayer.status)
    ) {
      const dedupKey = `card-leg-worse-${input.slateDate}-${leg.id}-${curPlayer.status}`;
      out.push({
        typeId: NOTIFY_TYPES.CARD_ALERT,
        title: "Card alert",
        body: `Card alert: ${player} ${rung} — now ${curPlayer.status}`,
        tag: dedupKey,
        dedupKey,
        url: "/nba-edge/?tab=today",
      });
    }
    for (const absent of findAbsenceInjuriesForLeg(leg, input.current)) {
      const lockedAbsent = lockedMap.get(absent.playerId);
      if (!lockedAbsent) continue;
      if (notifyStatusRank(absent.status) >= notifyStatusRank(lockedAbsent.status)) continue;
      if (notifyStatusRank(lockedAbsent.status) < 2) continue;
      const dedupKey = `card-abs-up-${input.slateDate}-${leg.id}-${absent.playerId}-${absent.status}`;
      out.push({
        typeId: NOTIFY_TYPES.CARD_ALERT,
        title: "Card alert",
        body: `Card alert: ${player} ${rung} — ${shortName(absent.playerName)} upgraded to ${injuryStatusLabel(absent.status)}`,
        tag: dedupKey,
        dedupKey,
        url: "/nba-edge/?tab=today",
      });
    }
  }
  return out;
}

export function slateWeekdayLabel(ymd: string, timeZone = "Australia/Sydney"): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return d.toLocaleDateString("en-AU", { timeZone, weekday: "long" });
}

export function mainPlayDisplayPrice(multis: MultiBet[]): number | null {
  const main = multis.find((m) => m.type === "mainPlay");
  if (!main) return null;
  const price = main.bestBookieTotal ?? main.combinedFairPrice ?? 0;
  return price > 1 ? price : null;
}

export function buildOfficialCardPush(input: {
  slateDate: string;
  multis: MultiBet[];
}): NotifyPushPayload | null {
  const price = mainPlayDisplayPrice(input.multis);
  if (price == null) return null;
  const day = slateWeekdayLabel(input.slateDate);
  const dedupKey = `official-card-${input.slateDate}`;
  return {
    typeId: NOTIFY_TYPES.OFFICIAL_CARD,
    title: "Card live",
    body: `${day} card is live: Main Play $${price.toFixed(2)}`,
    tag: dedupKey,
    dedupKey,
    url: "/nba-edge/?tab=today",
  };
}

export function pushSubscriptionStale(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}

export function notifyDedupSent(
  state: { lastSent: Record<string, Record<string, string>> },
  userId: string,
  dedupKey: string
): boolean {
  return Boolean(state.lastSent[userId]?.[dedupKey]);
}

export function markNotifyDedup(
  state: { lastSent: Record<string, Record<string, string>> },
  userId: string,
  dedupKey: string,
  at: string
): void {
  const row = state.lastSent[userId] ?? {};
  row[dedupKey] = at;
  state.lastSent[userId] = row;
}