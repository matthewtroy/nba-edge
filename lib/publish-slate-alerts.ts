import { countPricedPickLegs } from "./odds-cache-guard.js";
import { officialPricedLegHalvingLine } from "./official-slate-freeze.js";
import { isOfficialPublishOverdueForAlert } from "./app-publish-time.js";
import type { MetaJson, PickLeg } from "./types.js";
import type { PricedLegCounts } from "./odds-attach.js";

export function publishSlateAlertLines(input: {
  now: Date;
  tipDate: string;
  slateGameCount: number;
  picks: PickLeg[];
  meta: Pick<MetaJson, "officialCard" | "draftCard">;
  oddsLastPulled?: string;
  pricedLegCounts?: PricedLegCounts;
  officialPublished: boolean;
  publishTick: boolean;
  priorPricedLegs?: number;
}): string[] {
  const lines: string[] = [];
  const halving = officialPricedLegHalvingLine({
    tipDate: input.tipDate,
    priorPriced: input.priorPricedLegs ?? 0,
    nextPriced: countPricedPickLegs(input.picks),
    officialPublished: input.officialPublished,
  });
  if (halving) lines.push(halving);
  if (!input.publishTick || input.slateGameCount < 1) return lines;
  const publishOverdue = isOfficialPublishOverdueForAlert(input.now);
  if (publishOverdue && !input.officialPublished && !input.meta.officialCard) {
    const draft = input.meta.draftCard?.draft === true;
    lines.push(
      `::error::${input.tipDate} publish window passed with no official card` +
        (draft ? " (draft only)" : "")
    );
  }
  const pricedTotal =
    countPricedPickLegs(input.picks) ||
    Object.values(input.pricedLegCounts ?? {}).reduce((n, row) => n + row.priced, 0);
  if (
    input.oddsLastPulled &&
    input.picks.length > 0 &&
    pricedTotal === 0
  ) {
    lines.push(
      `::error::${input.tipDate} pricedLegCounts 0 but odds last pull ${input.oddsLastPulled}`
    );
  }
  return lines;
}