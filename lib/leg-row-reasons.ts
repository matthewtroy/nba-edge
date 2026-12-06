import type { PickLeg, ReasonAtTipSnapshot } from "./types.js";
import { normalizeLegReasons, reasonTexts } from "./leg-reason-types.js";
import { gateLegReasons } from "./reason-gate.js";
import { backfillDisplayReasons } from "./leg-reason-display.js";
import { filterRenderableReasonTexts, isProjectedTeamScoreReason } from "./reason-render-filter.js";

/** Up to three short reason lines for leg rows (structured reasons only). */
export function legRowReasonLines(
  leg: PickLeg,
  frozen?: Map<string, ReasonAtTipSnapshot>
): { text: string; injury: boolean }[] {
  const snap = frozen?.get(leg.id);
  const src = snap?.reasons ?? leg.reasons ?? [];
  const normalized = normalizeLegReasons(src);
  const priceLines = normalized.filter((r) => r.type === "price");
  const factual = normalized.filter((r) => r.type !== "price");
  const maxFactual = priceLines.length ? 2 : 3;
  const filled = backfillDisplayReasons(
    leg,
    gateLegReasons(factual, leg.market, maxFactual, leg.line)
  );
  const withPrice = priceLines.length ? [...filled, ...priceLines.slice(0, 1)] : filled;
  const texts = reasonTexts(withPrice);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of texts) {
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 3) break;
  }
  const filtered = filterRenderableReasonTexts(out);
  return filtered.map((text) => ({
    text,
    injury:
      /with .+ out[,:]|out →|out:|without him|without .+ →|min without|usage \+|reb \+|ast \+|shot volume|Teammate/i.test(
        text
      ),
    roleRisk: /^role risk:/i.test(text),
  }));
}

export { isProjectedTeamScoreReason };