import type { GradedProjectionLeg } from "./graded-leg.js";
import { GRADER_VERSION } from "./grader-version.js";
import { settleGamesSgms, type GamesSgmBetRow } from "./games-sgm-freeze.js";
import {
  profitUnitsForBet,
  settleOfficialBets,
  type OfficialBetRow,
} from "./official-bet-settle.js";
import type { OfficialCardFile } from "./official-card-time.js";
import { isQ1Market, Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";
import { picksTabLegRowsFromFreeze, type PicksTabLegRow } from "./picks-tab-freeze.js";
import { buildResultsSlice } from "./results-aggregate.js";
import type { ResultsSlice, SlateNotBuiltRow } from "./results-types.js";
import {
  settleMultiLegs,
  type CardLegResult,
  type SettledLegRow,
} from "./settle-core.js";

/** Apply current grading policy to a graded projection leg (no box refetch). */
export function applyCurrentGraderToGradedLeg(leg: GradedProjectionLeg): GradedProjectionLeg {
  if (!isQ1Market(leg.market) || Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return leg;
  if (leg.result === "void" && leg.actualValue == null) return leg;
  return { ...leg, result: "void", actualValue: null };
}

export function applyCurrentGraderToSettledLeg(leg: SettledLegRow): SettledLegRow {
  if (!isQ1Market(leg.market) || Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return leg;
  if (leg.result === "void" && leg.actualValue == null) return leg;
  return { ...leg, result: "void", actualValue: null };
}

function rematchBetFromLegs(
  bet: OfficialBetRow,
  legResults: Map<string, CardLegResult>
): OfficialBetRow {
  const result = settleMultiLegs(bet.legIds.map((id) => legResults.get(id) ?? "pending"));
  const stake = bet.stakeUnits;
  const combined = bet.publishedCombinedPrice;
  const trackUnits =
    result !== "pending" &&
    stake > 0 &&
    !(bet.betType === "q1Multi" && (combined == null || combined <= 1));
  const profit = trackUnits ? profitUnitsForBet(result, stake, combined) : result === "void" ? 0 : null;
  return {
    ...bet,
    result,
    profitUnits: profit,
    stakeUnits: trackUnits ? stake : result === "void" ? 0 : bet.stakeUnits,
  };
}

function rematchGamesSgmFromLegs(
  bet: GamesSgmBetRow,
  legResults: Map<string, CardLegResult>
): GamesSgmBetRow {
  const result = settleMultiLegs(bet.legIds.map((id) => legResults.get(id) ?? "pending"));
  const price = bet.settledPrice ?? bet.publishedCombinedPrice;
  return {
    ...bet,
    result,
    profitUnits: profitUnitsForBet(result, bet.stakeUnits, price),
    stakeUnits: result === "pending" ? 0 : bet.stakeUnits,
  };
}

export function slateNotBuiltFromCard(card: OfficialCardFile): SlateNotBuiltRow {
  return {
    slateDate: card.slateDate,
    notBuilt: card.notBuilt ?? [],
    gamesSgmNotBuilt: card.gamesSgms?.notBuilt ?? [],
  };
}

/**
 * Rebuild a frozen results slice under the current grader without refetching ESPN boxes.
 * Used when `graderVersion` mismatches so Q1 (and future policy) voids apply immediately.
 */
export function reapplyCurrentGraderToSlice(
  slice: ResultsSlice,
  card: OfficialCardFile | null,
  now: Date = new Date()
): ResultsSlice {
  const gradedLegs = slice.gradedLegs.map(applyCurrentGraderToGradedLeg);
  const officialLegs = slice.official.legs.map(applyCurrentGraderToSettledLeg);

  const legResults = new Map<string, CardLegResult>();
  for (const g of gradedLegs) legResults.set(g.id, g.result);
  for (const l of officialLegs) legResults.set(l.id, l.result);

  let officialBets: OfficialBetRow[];
  let gamesSgmBets: GamesSgmBetRow[];
  let picksTabRows: PicksTabLegRow[];

  if (card) {
    officialBets = settleOfficialBets(card, officialLegs);
    // Preserve extra / pre-app bets that aren't on the published card multis
    const publishedKeys = new Set(
      officialBets.map((b) => `${b.betType}|${b.variant ?? ""}|${b.legIds.join(",")}`)
    );
    for (const prev of slice.official.bets) {
      const key = `${prev.betType}|${prev.variant ?? ""}|${prev.legIds.join(",")}`;
      if (publishedKeys.has(key)) continue;
      officialBets.push(rematchBetFromLegs(prev, legResults));
    }
    gamesSgmBets = settleGamesSgms(card.slateDate, card.gamesSgms, legResults);
    picksTabRows = card.picksTabLegs?.length
      ? picksTabLegRowsFromFreeze(card.slateDate, card.picksTabLegs, gradedLegs)
      : (slice.picksTab?.legs ?? []).map((row) => {
          if (!isQ1Market(row.market) || Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return row;
          return { ...row, result: "void" as const };
        });
  } else {
    officialBets = slice.official.bets.map((b) => rematchBetFromLegs(b, legResults));
    gamesSgmBets = (slice.gamesSgm?.bets ?? []).map((b) => rematchGamesSgmFromLegs(b, legResults));
    picksTabRows = (slice.picksTab?.legs ?? []).map((row) => {
      if (!isQ1Market(row.market) || Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return row;
      return { ...row, result: "void" as const };
    });
  }

  const notBuiltBySlate = card ? [slateNotBuiltFromCard(card)] : slice.notBuiltBySlate;

  const next = buildResultsSlice({
    officialLegs,
    officialBets,
    valueLegRows: slice.valueLegs.legs,
    gradedLegs,
    gamesSgmBets,
    picksTabLegRows: picksTabRows,
    closingLine: slice.closingLine,
    impliedTeamTotalCorrelation: slice.impliedTeamTotalCorrelation,
    mainPlayRecord: slice.mainPlayRecord,
    now,
    notBuiltBySlate,
  });
  return { ...next, graderVersion: GRADER_VERSION };
}
