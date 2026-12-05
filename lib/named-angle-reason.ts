import type { LegReasonType, PickLeg } from "./types.js";

function reasonText(reason: PickLeg["reasons"][number]): string {
  return reason.text;
}

/** An R tag's first reason names the absence. An R1-rate tag leads with the per-minute line. */
export function leadNamedAngleReason(leg: PickLeg): void {
  const reasons = leg.reasons ?? [];
  const texts = reasons.map(reasonText);
  const hasAbsenceTag = (leg.tags ?? []).some((tag) => /^playbook:R[1-4]$/.test(tag));
  const hasRate = (leg.tags ?? []).includes("R1-rate");
  const absence =
    texts.find((text) => / out:/i.test(text)) ??
    (/ out:/i.test(leg.reasonLine ?? "") ? leg.reasonLine ?? "" : "");
  const rate =
    texts.find((text) => text.startsWith("Per-minute:")) ??
    (leg.reasonLine?.startsWith("Per-minute:") ? leg.reasonLine : "");
  const lead = hasAbsenceTag ? absence : hasRate ? rate : "";
  if (!lead) return;
  const rest = reasons.filter((reason) => reasonText(reason) !== lead);
  const type: LegReasonType = hasAbsenceTag ? "injury" : "min";
  leg.reasons = [{ type, text: lead }, ...rest].slice(0, 5);
  leg.reasonLine = lead;
}
