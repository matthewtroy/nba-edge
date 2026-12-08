import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, PlayerGameLog, ReasonAtTipSnapshot } from "./types.js";
import { normalizeLegReasons, reasonTexts } from "./leg-reason-types.js";
import { gateLegReasons } from "./reason-gate.js";
import { backfillDisplayReasons } from "./leg-reason-display.js";
import { filterRenderableReasonTexts, isProjectedTeamScoreReason } from "./reason-render-filter.js";
import { mergeTeammateContingentLiveReasons } from "./teammate-contingent-leg-reason.js";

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
  const filled = backfillDisplayReasons(
    leg,
    gateLegReasons(factual, leg.market, 3, leg.line)
  );
  const texts = reasonTexts(filled);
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
  return rows.slice(0, 3);
}

export { isProjectedTeamScoreReason };