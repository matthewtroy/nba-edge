import { describe, expect, it } from "vitest";
import { isScoutWindowSydney, scoutWindowOpenAtSydney } from "../lib/scout-window";
import type { SlateGame } from "../lib/types";

describe("scout window", () => {
  const game: SlateGame = {
    id: "g1",
    startTime: "2026-11-30T06:00:00.000Z",
    startTimeSydney: "5:00 pm",
    homeTeam: "A",
    awayTeam: "B",
    homeTeamId: "1",
    awayTeamId: "2",
    consensusTotal: 220,
    consensusSpread: 0,
    homeB2B: false,
    awayB2B: false,
    status: "final",
  };

  it("opens by 4pm Sydney until 9:50pm", () => {
    const openAt = scoutWindowOpenAtSydney(new Date("2026-11-30T05:00:00.000Z"), [game]);
    const fivePm = new Date("2026-11-30T06:05:00.000Z");
    expect(isScoutWindowSydney(fivePm, openAt)).toBe(true);
    const tenPm = new Date("2026-11-30T11:05:00.000Z");
    expect(isScoutWindowSydney(tenPm, openAt)).toBe(false);
  });
});