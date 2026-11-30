import type { MilestoneBox } from "./grading.js";
import { milestoneStatLine, gradeLegFromBox } from "./grading.js";
import type { PickLeg } from "./types.js";

export function milestoneSettleSubtitle(
  leg: PickLeg,
  box: MilestoneBox | undefined,
  result: "won" | "lost" | "void" | "pending" | undefined
): string | null {
  if (!box || result !== "won") return null;
  if (leg.market !== "td" && leg.market !== "dd") return null;
  const graded = gradeLegFromBox(leg, box);
  if (graded !== "hit") return null;
  const label = leg.market === "td" ? "Triple-double ✓" : "Double-double ✓";
  return `${label} · ${milestoneStatLine(box)}`;
}