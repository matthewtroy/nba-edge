import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, PlayerGameLog, ReasonAtTipSnapshot } from "./types.js";
import { normalizeLegReasons, reasonTexts } from "./leg-reason-types.js";
import { gateLegReasons } from "./reason-gate.js";
import { backfillDisplayReasons } from "./leg-reason-display.js";
import { filterRenderableReasonTexts, isProjectedTeamScoreReason } from "./reason-render-filter.js";
import {
  formatCrossStatInjuryAlso,
  injuryHeadlineMatchesMarket,
} from "./injury-reason.js";
import { mergeTeammateContingentLiveReasons } from "./teammate-contingent-leg-reason.js";
import { isLineContextHeadline } from "./leg-line-context.js";

export type LegRowReasonOpts = {
  liveInjuries?: InjuryEntry[];
  injuriesAtTip?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
};

/** Up to three short reason lines for leg rows (structured reasons only). */
export function legRowReasonLines(
  leg: PickLeg,
  frozen?: Map<string, ReasonAtTipSnapshot>,
  opts?: LegRowReasonOpts
): { text: string; injury: boolean; roleRisk?: boolean }[] {
  const snap = frozen?.get(leg.id);
  const src = snap?.reasons ?? leg.reasons ?? [];
  const normalized = normalizeLegReasons(src);
  const factual = normalized.filter((r) => r.type !== "price");
  const gated = gateLegReasons(factual, leg.market, 4, leg.line);
  const displayGated = gated.filter((r) => {
    if (r.type !== "injury") return true;
    return injuryHeadlineMatchesMarket(r.text, leg.market);
  });
  const filled = backfillDisplayReasons(leg, displayGated.length ? displayGated : gated);
  const injuryAlso = new Set<string>();
  for (const r of normalized) {
    if (r.type !== "injury" && !/out\s*→|out:/i.test(r.text)) continue;
    if (injuryHeadlineMatchesMarket(r.text, leg.market)) continue;
    const also = formatCrossStatInjuryAlso(r.text, leg.market);
    if (also) injuryAlso.add(also);
  }
  const texts = reasonTexts(filled);
  const lineHeadline = texts.find((t) => isLineContextHeadline(t));
  const seen = new Set<string>();
  const out: string[] = [];
  if (lineHeadline) {
    seen.add(lineHeadline.toLowerCase());
    out.push(lineHeadline);
  }
  for (const t of texts) {
    if (lineHeadline && t === lineHeadline) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 5) break;
  }
  for (const also of injuryAlso) {
    if (out.length >= 5) break;
    if (seen.has(also.toLowerCase())) continue;
    seen.add(also.toLowerCase());
    out.push(also);
  }
  const filtered = filterRenderableReasonTexts(out);
  let rows: { text: string; injury: boolean; roleRisk: boolean }[] = filtered.map(
    (text) => ({
      text,
      injury:
        /with .+ out[,:]|out →|out:|without him|without .+ →|min without|usage \+|reb \+|ast \+|shot volume|Teammate/i.test(
          text
        ),
      roleRisk: /^role risk:/i.test(text) || /^risk:/i.test(text),
    })
  );
  if (
    opts?.liveInjuries?.length &&
    opts.injuriesAtTip?.length &&
    opts.logsByPlayer?.size
  ) {
    rows = mergeTeammateContingentLiveReasons(
      rows,
      leg,
      opts.liveInjuries,
      opts.injuriesAtTip,
      opts.logsByPlayer,
      opts.cache
    );
  }
  return rows.slice(0, 5);
}

export { isProjectedTeamScoreReason };