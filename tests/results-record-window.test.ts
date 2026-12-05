import { describe, expect, it } from "vitest";
import {
  applyOfficialRecordWindow,
  filterOfficialBetsForRecord,
  tagEarlierSystemMainPlays,
} from "../lib/results-record-window";
import { RECORD_START_SLATE } from "../lib/record-start-slate";
import type { OfficialBetRow } from "../lib/official-bet-settle";
import type { ValueLegRow } from "../lib/value-leg-track";
import { preAppMainPlayRows, loadPreAppMainPlays } from "../lib/pre-app-main-plays";

describe("official record window", () => {
  it(`starts at ${RECORD_START_SLATE}`, () => {
    expect(RECORD_START_SLATE).toBe("2026-12-06");
  });

  it("keeps all Main Play bets and drops other pre-start slates", () => {
    const bets: OfficialBetRow[] = [
      {
        slateDate: "2026-11-26",
        betType: "mainPlay",
        label: "Main Play",
        legIds: ["a"],
        result: "lost",
        profitUnits: -1,
        stakeUnits: 1,
      },
      {
        slateDate: "2026-11-26",
        betType: "booster",
        label: "Booster",
        legIds: ["b"],
        result: "won",
        profitUnits: 2,
        stakeUnits: 1,
      },
      {
        slateDate: "2026-12-06",
        betType: "booster",
        label: "Booster",
        legIds: ["c"],
        result: "won",
        profitUnits: 1,
        stakeUnits: 1,
      },
    ];
    const kept = filterOfficialBetsForRecord(bets);
    expect(kept.map((b) => `${b.slateDate}:${b.betType}`)).toEqual([
      "2026-11-26:mainPlay",
      "2026-12-06:booster",
    ]);
    expect(kept[0]!.recordSystem).toBe("earlier-system");
    expect(kept[1]!.recordSystem).toBeUndefined();
  });

  it("pre-app rows are earlier-system", () => {
    const rows = preAppMainPlayRows(loadPreAppMainPlays(process.cwd()));
    expect(rows.every((r) => r.recordSystem === "earlier-system")).toBe(true);
  });

  it("wipes value singles before record start", () => {
    const legs: ValueLegRow[] = [
      {
        id: "1",
        slateDate: "2026-12-05",
        playerName: "A",
        market: "pts",
        line: 20,
        result: "won",
        price: 2,
        bookie: "TAB",
        fairPrice: 1.7,
        edgeVsFair: 0.17,
        probability: 0.6,
      },
      {
        id: "2",
        slateDate: "2026-12-06",
        playerName: "B",
        market: "reb",
        line: 8,
        result: "lost",
        price: 2.1,
        bookie: "TAB",
        fairPrice: 1.8,
        edgeVsFair: 0.16,
        probability: 0.55,
      },
    ];
    const windowed = applyOfficialRecordWindow({
      officialLegs: [],
      officialBets: [],
      valueLegRows: legs,
      gradedLegs: [],
    });
    expect(windowed.valueLegRows).toHaveLength(1);
    expect(windowed.valueLegRows[0]!.slateDate).toBe("2026-12-06");
  });

  it("tags earlier-system without double-wrapping", () => {
    const bets = tagEarlierSystemMainPlays([
      {
        slateDate: "2026-10-30",
        betType: "mainPlay",
        label: "Main Play",
        legIds: [],
        result: "won",
        profitUnits: 7,
        stakeUnits: 1,
        recordSystem: "earlier-system",
      },
    ]);
    expect(bets[0]!.recordSystem).toBe("earlier-system");
  });
});