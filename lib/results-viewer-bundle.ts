import type { GradedProjectionLeg } from "./graded-leg.js";
import type { PicksTabLegRow } from "./picks-tab-freeze.js";
import type { PicksTabResultsBlock } from "./picks-tab-freeze.js";
import type { ResultsSlice } from "./results-types.js";

/** First-paint aggregate without heavy leg arrays. */
export type ResultsSummaryJson = Omit<ResultsSlice, "gradedLegs" | "picksTab"> & {
  picksTab?: Omit<PicksTabResultsBlock, "legs">;
};

export interface ResultsDetailsJson {
  updatedAt: string;
  gradedLegs: GradedProjectionLeg[];
  picksTabLegs: PicksTabLegRow[];
}

export function buildResultsViewerFiles(slice: ResultsSlice): {
  summary: ResultsSummaryJson;
  details: ResultsDetailsJson;
} {
  const picksTabLegs = slice.picksTab?.legs ?? [];
  const { gradedLegs, picksTab, ...rest } = slice;
  let summaryPicksTab: ResultsSummaryJson["picksTab"];
  if (picksTab) {
    const { legs: _legs, ...agg } = picksTab;
    summaryPicksTab = agg;
  }
  const summary: ResultsSummaryJson = {
    ...rest,
    picksTab: summaryPicksTab,
  };
  const details: ResultsDetailsJson = {
    updatedAt: slice.updatedAt,
    gradedLegs: gradedLegs ?? [],
    picksTabLegs,
  };
  return { summary, details };
}

export function mergeResultsViewerFiles(
  summary: ResultsSummaryJson,
  details: ResultsDetailsJson | null | undefined
): ResultsSlice {
  const picksTab: PicksTabResultsBlock | undefined = summary.picksTab
    ? {
        ...summary.picksTab,
        legs: details?.picksTabLegs ?? [],
      }
    : undefined;
  return {
    ...summary,
    gradedLegs: details?.gradedLegs ?? [],
    picksTab,
  };
}