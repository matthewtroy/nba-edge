import type { PickLeg } from "./types.js";

/** e.g. `Model: 29% → 51% (Turner out)` when absence projection moved model p. */
export function legSheetAbsenceModelLine(leg: PickLeg): string | null {
  if (!leg.absenceAdjusted || leg.preAbsenceProbability == null) return null;
  const post = leg.modelProbability ?? leg.probability;
  const prePct = Math.round(leg.preAbsenceProbability * 100);
  const postPct = Math.round(post * 100);
  if (prePct === postPct) return null;
  const name =
    leg.reasons
      ?.map((r) => (typeof r === "string" ? r : r.text))
      .find((t) => / out: /i.test(t))
      ?.match(/^"?(\w+) out:/i)?.[1] ?? "Out";
  return `Model: ${prePct}% → ${postPct}% (${name} out)`;
}