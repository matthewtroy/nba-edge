import type { MilestoneBox } from "./grading.js";
import {
  milestoneStatCount,
  milestoneStatLine,
  milestoneRequiredCount,
  isMilestoneMarket,
} from "./grading.js";
import type { PickLeg } from "./types.js";
import type { LiveLegState } from "./live-leg.js";

/** Progress / settle copy for DD/TD legs (categories count + stat line). */
export function milestoneLegProgressLabel(input: {
  market: "dd" | "td";
  box?: MilestoneBox;
  actualValue: number | null;
  state: LiveLegState;
}): string {
  const required = milestoneRequiredCount(input.market)!;
  const short = input.market === "td" ? "TD" : "DD";
  const cats =
    input.box != null
      ? milestoneStatCount(input.box)
      : input.actualValue != null
        ? input.actualValue
        : null;
  const catPart =
    cats != null
      ? `${cats} cat${cats === 1 ? "" : "s"} 10+`
      : `need ${required} cats 10+`;
  const statPart = input.box ? milestoneStatLine(input.box) : null;
  const body = statPart ? `${catPart}, ${statPart}` : catPart;
  if (input.state === "void") return `${short}: ${body}`;
  if (input.state === "won") return `${short}: ${body} ✓`;
  if (input.state === "lost") return `${short}: ${body} ✗`;
  if (input.state === "live") return `${short}: ${body}`;
  return `${short}: ${body}`;
}

export function milestoneLegProgressLabelForPick(
  leg: PickLeg,
  state: LiveLegState,
  box: MilestoneBox | undefined,
  actualValue: number | null
): string | null {
  if (!isMilestoneMarket(leg.market)) return null;
  return milestoneLegProgressLabel({
    market: leg.market,
    box,
    actualValue,
    state,
  });
}