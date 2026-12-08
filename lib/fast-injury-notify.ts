import type { InjuryEntry, PickLeg } from "./types.js";
import type { PlayerGameLog } from "./types.js";
import { NOTIFY_TYPES, type NotifyTypeId } from "./notify-events.js";
import type { NotifyPushPayload } from "./notify-triggers.js";
import { contingentPlaysForInjury } from "./contingent-if-sits.js";
import {
  formatFastInjuryAlertBody,
  injuryChangeIsAlertWorthy,
  injuryChangeIsUpgrade,
  officialCardLegHit,
  type FastInjuryChange,
} from "./fast-injury-alert-copy.js";
import { loadOfficialCard } from "./official-card.js";
import { slateDataDir } from "./data-index.js";

export function detectFastInjuryChanges(input: {
  priorByPlayer: Record<string, string>;
  current: InjuryEntry[];
}): FastInjuryChange[] {
  const out: FastInjuryChange[] = [];
  for (const injury of input.current) {
    const prev = input.priorByPlayer[injury.playerId];
    if (
      !injuryChangeIsAlertWorthy(prev, injury.status) &&
      !injuryChangeIsUpgrade(prev, injury.status)
    ) {
      continue;
    }
    out.push({ injury, previousStatus: prev });
  }
  return out;
}

export function buildFastInjuryReportPushes(input: {
  slateDate: string;
  dataRoot: string;
  now: Date;
  priorByPlayer: Record<string, string>;
  current: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
}): NotifyPushPayload[] {
  const changes = detectFastInjuryChanges({
    priorByPlayer: input.priorByPlayer,
    current: input.current,
  });
  if (!changes.length) return [];

  const official = loadOfficialCard(slateDataDir(input.dataRoot, input.slateDate));
  const cardLegIds = new Set<string>();
  for (const m of official?.multis ?? []) {
    for (const id of m.legs) cardLegIds.add(id);
  }
  const cardLegs = input.picks.filter((p) => cardLegIds.has(p.id));

  const names = new Map<string, string>();
  for (const p of input.picks) names.set(p.playerId, p.playerName);
  for (const i of input.current) names.set(i.playerId, i.playerName);

  const pushes: NotifyPushPayload[] = [];
  for (const change of changes) {
    if (!injuryChangeIsAlertWorthy(change.previousStatus, change.injury.status)) continue;
    const teamIds = input.teamPlayerIdsByTeam.get(change.injury.teamId) ?? [];
    const contingent = contingentPlaysForInjury(change.injury, {
      injuries: input.current,
      picks: input.picks,
      logsByPlayer: input.logsByPlayer,
      teamPlayerIds: teamIds,
      nameByPlayer: names,
    });
    const cardAffected = officialCardLegHit(cardLegs, change.injury, input.current);
    const body = formatFastInjuryAlertBody({
      change,
      now: input.now,
      contingent,
      cardAffected,
    });
    const dedupKey = `fast-inj-${input.slateDate}-${change.injury.playerId}-${change.injury.status}`;
    pushes.push({
      typeId: NOTIFY_TYPES.INJURY_DOWNGRADE as NotifyTypeId,
      title: cardAffected ? "Injury · card affected" : "Injury report",
      body,
      tag: dedupKey,
      dedupKey,
      url: "/nba-edge/?tab=injuries",
    });
  }
  return pushes;
}