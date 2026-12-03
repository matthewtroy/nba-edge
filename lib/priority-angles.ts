import type { PickLeg } from "./types.js";

/** Legs the card should rank ahead of the ordinary angle pool. */
export const PRIORITY_ANGLE_TAGS = ["R1-ramp", "breaking-angle", "before-the-news"] as const;

export function isPriorityAngleLeg(leg: PickLeg): boolean {
  const tags = leg.tags ?? [];
  return PRIORITY_ANGLE_TAGS.some((tag) => tags.includes(tag));
}

export function priorityAngleCount(legs: PickLeg[]): number {
  return legs.filter(isPriorityAngleLeg).length;
}
