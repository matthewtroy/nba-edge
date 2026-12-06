import type { OfficialBetRow } from "./official-bet-settle.js";
import type { ValueLegRow } from "./value-leg-track.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import type { GamesSgmBetRow } from "./games-sgm-freeze.js";
import type { PicksTabLegRow } from "./picks-tab-freeze.js";
import type { SettledLegRow } from "./settle-core.js";
import { RECORD_START_SLATE, slateOnOfficialRecord } from "./record-start-slate.js";

export const EARLIER_SYSTEM_RECORD = "earlier-system" as const;

export function officialBetInRecord(bet: OfficialBetRow): boolean {
  return bet.betType === "mainPlay" || slateOnOfficialRecord(bet.slateDate);
}

export function tagEarlierSystemMainPlays(bets: OfficialBetRow[]): OfficialBetRow[] {
  return bets.map((bet) => {
    if (bet.betType !== "mainPlay" || bet.slateDate >= RECORD_START_SLATE) return bet;
    if (bet.recordSystem === EARLIER_SYSTEM_RECORD) return bet;
    return { ...bet, recordSystem: EARLIER_SYSTEM_RECORD };
  });
}

export function filterOfficialBetsForRecord(bets: OfficialBetRow[]): OfficialBetRow[] {
  return tagEarlierSystemMainPlays(bets.filter(officialBetInRecord));
}

export function filterValueLegsForRecord(legs: ValueLegRow[]): ValueLegRow[] {
  return legs.filter((l) => slateOnOfficialRecord(l.slateDate));
}

export function filterGradedLegsForRecord(legs: GradedProjectionLeg[]): GradedProjectionLeg[] {
  return legs.filter((l) => slateOnOfficialRecord(l.slateDate));
}

export function filterGamesSgmForRecord(bets: GamesSgmBetRow[]): GamesSgmBetRow[] {
  return bets.filter((b) => slateOnOfficialRecord(b.slateDate));
}

export function filterPicksTabLegsForRecord(legs: PicksTabLegRow[]): PicksTabLegRow[] {
  return legs.filter((l) => slateOnOfficialRecord(l.slateDate));
}

/** Official legs that contribute to aggregate CLV / leg lists after the record window. */
export function filterOfficialLegsForRecord(
  legs: SettledLegRow[],
  officialBets: OfficialBetRow[]
): SettledLegRow[] {
  const betLegIds = new Set<string>();
  for (const bet of officialBets) {
    for (const id of bet.legIds) betLegIds.add(id);
  }
  return legs.filter(
    (leg) =>
      betLegIds.has(leg.id) ||
      (leg.slateDate != null && slateOnOfficialRecord(leg.slateDate))
  );
}

export interface RecordWindowInput {
  officialLegs: SettledLegRow[];
  officialBets: OfficialBetRow[];
  valueLegRows: ValueLegRow[];
  gradedLegs: GradedProjectionLeg[];
  gamesSgmBets?: GamesSgmBetRow[];
  picksTabLegRows?: PicksTabLegRow[];
}

export function applyOfficialRecordWindow(input: RecordWindowInput): RecordWindowInput {
  const officialBets = filterOfficialBetsForRecord(input.officialBets);
  const valueLegRows = filterValueLegsForRecord(input.valueLegRows);
  const gradedLegs = filterGradedLegsForRecord(input.gradedLegs);
  const gamesSgmBets = input.gamesSgmBets?.length
    ? filterGamesSgmForRecord(input.gamesSgmBets)
    : input.gamesSgmBets;
  const picksTabLegRows = input.picksTabLegRows?.length
    ? filterPicksTabLegsForRecord(input.picksTabLegRows)
    : input.picksTabLegRows;
  const officialLegs = filterOfficialLegsForRecord(input.officialLegs, officialBets);
  return { officialLegs, officialBets, valueLegRows, gradedLegs, gamesSgmBets, picksTabLegRows };
}