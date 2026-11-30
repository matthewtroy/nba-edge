import type { PickLeg } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

export const CLV_TRACK_GROUPS = [
  "picks",
  "officialCard",
  "value",
  "highProbability",
  "gamesSgm",
  "playbook",
] as const;

export type ClvTrackGroup = (typeof CLV_TRACK_GROUPS)[number];

export function gamesSgmLegIdSet(
  gamesSgms: { bets: { legs: string[] }[] } | undefined
): Set<string> {
  const ids = new Set<string>();
  for (const bet of gamesSgms?.bets ?? []) {
    for (const id of bet.legs) ids.add(id);
  }
  return ids;
}

export function clvGroupsForLeg(
  leg: PickLeg,
  officialBet: boolean,
  gamesSgmLegIds: Set<string>
): ClvTrackGroup[] {
  const groups: ClvTrackGroup[] = ["picks"];
  if (officialBet) groups.push("officialCard");
  if (leg.tags?.includes("Value")) groups.push("value");
  if (leg.tags?.includes("High probability")) groups.push("highProbability");
  if (gamesSgmLegIds.has(leg.id)) groups.push("gamesSgm");
  if (leg.tags?.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))) groups.push("playbook");
  return groups;
}