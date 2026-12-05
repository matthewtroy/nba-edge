import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import {
  absenceWithoutStatFromLeg,
  compactLastTenBoxScores,
  legSheetHighlightColumn,
  legSheetSplitRows,
  legSheetStatsView,
  legSheetVisibleBoxColumns,
  stampLegSheetBoxScores,
} from "../lib/leg-sheet-stats";

const legSheet = readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);
const statsUi = readFileSync(
  path.join(process.cwd(), "src/components/LegSheetStats.tsx"),
  "utf8"
);

function sampleLogs(): PlayerGameLog[] {
  return [
    {
      gameId: "1",
      date: "2026-11-29",
      minutes: 32,
      pts: 22,
      reb: 6,
      ast: 4,
      threes: 2,
      opponent: "Boston Celtics",
      opponentTeamId: "2",
      isHome: true,
    },
    {
      gameId: "2",
      date: "2026-11-27",
      minutes: 28,
      pts: 14,
      reb: 3,
      ast: 2,
      threes: 1,
      opponent: "Memphis Grizzlies",
      opponentTeamId: "29",
      isHome: false,
    },
  ];
}

function sampleLeg(overrides: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "p1",
    gameId: "g1",
    team: "Orlando Magic",
    opponent: "Boston Celtics",
    playerId: "1",
    playerName: "Test",
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.55,
    tags: [],
    reasons: [],
    seasonAvg: { pts: 18, reb: 5, ast: 3, threes: 1 },
    recentTenVsLine: ["hit", "miss"],
    ...overrides,
  };
}

describe("leg sheet stats lib", () => {
  it("stamps compact last-ten box scores from logs", () => {
    const rows = stampLegSheetBoxScores(sampleLogs());
    expect(rows).toHaveLength(2);
    expect(rows[0]?.pts).toBe(22);
    expect(rows[0]?.opp).toBe("BOS");
    expect(rows[1]?.opp).toBe("@MEM");
  });

  it("hides box columns with no values", () => {
    const rows = compactLastTenBoxScores([
      {
        gameId: "1",
        date: "2026-11-29",
        minutes: 30,
        pts: 20,
        reb: 5,
        ast: 3,
        threes: 0,
        opponent: "Boston Celtics",
      },
    ]);
    const cols = legSheetVisibleBoxColumns("pts", rows);
    expect(cols).toContain("pts");
    expect(cols).not.toContain("q1pts");
  });

  it("highlights leg market column", () => {
    expect(legSheetHighlightColumn("reb")).toBe("reb");
    expect(legSheetHighlightColumn("3pm")).toBe("3pm");
  });

  it("parses without split from absence reason", () => {
    const leg = sampleLeg({
      market: "ast",
      reasons: [
        {
          type: "injury",
          text: "Lillard out: Camara 5.2 ast, 31 min in 4 games without him (season 3.1)",
        },
      ],
    });
    expect(absenceWithoutStatFromLeg(leg)?.value).toBe(5.2);
    expect(absenceWithoutStatFromLeg(leg)?.sample).toBe(4);
  });

  it("builds season, H/A, vs opp, and without split rows", () => {
    const leg = sampleLeg({
      reasons: [
        {
          type: "injury",
          text: "X out: Test 19.0 pts, 30 min in 3 games without him (season 18.0)",
        },
      ],
    });
    const splits = legSheetSplitRows(leg, sampleLogs(), "2");
    expect(splits.some((s) => s.key === "season")).toBe(true);
    expect(splits.some((s) => s.key === "home")).toBe(true);
    expect(splits.some((s) => s.key === "away")).toBe(true);
    expect(splits.some((s) => s.key === "vsOpp")).toBe(true);
    expect(splits.some((s) => s.key === "without")).toBe(true);
  });

  it("stats view synthesizes rows when only legacy stat values exist", () => {
    const leg = sampleLeg({
      lastTenStatValues: [20, 18],
      lastTenGameDates: ["2026-11-29", "2026-11-28"],
      lastTenOpponentAbbrevs: ["BOS", "@MEM"],
    });
    const view = legSheetStatsView(leg, leg, "2");
    expect(view.boxScores).toHaveLength(2);
    expect(view.columns).toContain("pts");
  });
});

describe("leg sheet stats UI source", () => {
  it("uses Overview and Stats tabs; last 10 lives on Stats", () => {
    expect(legSheet).toContain("leg-sheet-tabs");
    expect(legSheet).toContain("leg-sheet-tab-stats");
    expect(legSheet).toContain("leg-sheet-overview");
    expect(legSheet).not.toContain("leg-sheet-last10");
    expect(legSheet).toContain("LegSheetStats");
    expect(legSheet).toContain("leg-sheet-panel-390");
    expect(statsUi).toContain("leg-sheet-last10");
    expect(statsUi).toContain("leg-sheet-box-table");
    expect(statsUi).toContain("leg-sheet-stats-splits");
  });
});