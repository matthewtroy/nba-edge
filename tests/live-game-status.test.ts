import { describe, expect, it } from "vitest";
import type { SlateGame } from "../lib/types";
import {
  formatLiveGameClockLabel,
  formatLiveGameScoreboardLine,
  legLiveGameStatusLine,
} from "../lib/live-game-status";
import type { LiveGameBoard } from "../lib/live-source";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-11-30T00:00Z",
  startTimeSydney: "11:00 am",
  homeTeam: "Los Angeles Lakers",
  awayTeam: "Memphis Grizzlies",
  homeTeamId: "13",
  awayTeamId: "29",
  status: "live",
};

function board(
  partial: Partial<LiveGameBoard> & Pick<LiveGameBoard, "phase">
): LiveGameBoard {
  return {
    gameId: "g1",
    status: partial.phase,
    period: partial.period ?? 3,
    statusDetail: partial.statusDetail ?? "",
    ...partial,
  };
}

describe("formatLiveGameClockLabel", () => {
  it("normalises halftime", () => {
    expect(formatLiveGameClockLabel("Halftime", 2)).toBe("Half");
  });
  it("passes through quarter clock", () => {
    expect(formatLiveGameClockLabel("Q3 4:12", 3)).toBe("Q3 4:12");
  });
  it("formats overtime clock from period", () => {
    expect(formatLiveGameClockLabel("0:45", 5)).toBe("OT1 0:45");
  });
});

describe("formatLiveGameScoreboardLine", () => {
  it("formats away–home score and clock", () => {
    const line = formatLiveGameScoreboardLine(
      board({
        phase: "live",
        awayAbbrev: "MEM",
        homeAbbrev: "LAL",
        awayScore: 54,
        homeScore: 48,
        statusDetail: "Q3 4:12",
        period: 3,
      }),
      game
    );
    expect(line).toBe("MEM 54–48 LAL · Q3 4:12");
  });
  it("returns Final when phase is final", () => {
    expect(
      formatLiveGameScoreboardLine(board({ phase: "final", statusDetail: "Final" }), game)
    ).toBe("Final");
  });
  it("is hidden for scheduled", () => {
    expect(
      formatLiveGameScoreboardLine(board({ phase: "scheduled", statusDetail: "7:30 PM" }), game)
    ).toBeNull();
  });
});

describe("legLiveGameStatusLine", () => {
  it("shows Final until leg settles", () => {
    const row = legLiveGameStatusLine(
      board({ phase: "final", statusDetail: "Final" }),
      game,
      { state: "live", actual: 10, line: 20, progress: 0.5 }
    );
    expect(row?.text).toBe("Final");
  });
  it("hides after leg is won", () => {
    expect(
      legLiveGameStatusLine(board({ phase: "final", statusDetail: "Final" }), game, {
        state: "won",
        actual: 22,
        line: 20,
        progress: null,
      })
    ).toBeNull();
  });
});