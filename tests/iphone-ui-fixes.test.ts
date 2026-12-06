import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { PickLeg } from "../lib/types";
import type { OfficialLegSnapshot } from "../lib/official-card-time";
import { picksByIdFromOfficialSnapshots } from "../lib/official-leg-snapshot";
import { legRowReasonLines } from "../lib/leg-row-reasons";
import {
  filterRenderableReasonTexts,
  isProjectedTeamScoreReason,
  PROJECTED_TEAM_SCORE_REASON,
} from "../lib/reason-render-filter";
import {
  legProgressFillClass,
  legProgressLineCleared,
} from "../lib/live-leg-ui";
import type { LiveLegView } from "../lib/live-leg";
import {
  formatLiveGameClockLabel,
  formatLiveGameScoreboardLine,
} from "../lib/live-game-status";
import type { LiveGameBoard } from "../lib/live-source";
import type { SlateGame } from "../lib/types";
import { buildResultsSlice } from "../lib/results-aggregate";
import {
  normalizeResultsMarketKey,
  valueLegRowsFromExtraSingleLegBets,
} from "../lib/extra-single-value-legs";
import { sortedByMarketEntries, milestoneMarketEmptyCopy } from "../lib/results-by-market-display";
import type { OfficialBetRow } from "../lib/official-bet-settle";
import type { GradedProjectionLeg } from "../lib/graded-leg";
import { ResultsScreen } from "../src/screens/ResultsScreen";
import type { DataBundle } from "../src/hooks/useData";
import { LegProgress } from "../src/components/LegProgress";
import { MultiLegRow } from "../src/components/MultiLegRow";

const liveView = (partial: Partial<LiveLegView> & Pick<LiveLegView, "state">): LiveLegView => ({
  line: 20,
  actual: 12,
  progress: 0.6,
  ...partial,
});

describe("iphone ui fix 1 — leg row live tint edge-to-edge", () => {
  it("multi card leg stack cancels card horizontal padding", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/MultiCard.tsx"), "utf8");
    expect(src).toMatch(/legRowsStack[\s\S]*-mx-4/);
    expect(src).toMatch(/data-testid="multi-card-leg-rows"/);
  });
});

describe("iphone ui fix 2 — progress bar colours", () => {
  it("live below line uses neutral fill; green only when line cleared", () => {
    expect(legProgressFillClass(liveView({ state: "live", actual: 12, line: 20 }))).toMatch(/white/);
    expect(legProgressLineCleared(liveView({ state: "live", actual: 12, line: 20 }))).toBe(false);
    expect(legProgressFillClass(liveView({ state: "live", actual: 22, line: 20 }))).toMatch(/green/);
    expect(legProgressFillClass(liveView({ state: "won", actual: 22, line: 20 }))).toMatch(/green/);
    expect(legProgressFillClass(liveView({ state: "lost", actual: 14, line: 20 }))).toMatch(/red/);
    expect(legProgressFillClass(liveView({ state: "pending" }))).toMatch(/white\/15/);
  });

  /**
   * @vitest-environment jsdom
   */
  it("LegProgress omits track for pending legs", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(createElement(LegProgress, { view: liveView({ state: "pending" }) }));
    expect(host.querySelector("[data-testid='leg-progress']")).toBeNull();
    root.unmount();
    host.remove();
  });
});

describe("iphone ui fix 3 — projected team score reason", () => {
  const storedReason = "Orlando Magic projected 112 (+7 on avg)";

  it("regex matches stored snapshot copy", () => {
    expect(PROJECTED_TEAM_SCORE_REASON.test(storedReason)).toBe(true);
    expect(isProjectedTeamScoreReason(storedReason)).toBe(true);
  });

  it("filters at render from legSnapshots-backed pick", () => {
    const snap: OfficialLegSnapshot = {
      id: "x-pts-15",
      playerId: "x",
      playerName: "Test",
      gameId: "g",
      team: "Orlando Magic",
      market: "pts",
      line: 15,
      publishedBookie: "TAB",
      fairPrice: 2,
      takeAt: 2.1,
      probability: 0.5,
      reasons: [
        { type: "context", text: storedReason },
        { type: "rank", text: "Averages 18.0 pts, 4th of 20" },
      ],
    };
    const pick = picksByIdFromOfficialSnapshots({ "x-pts-15": snap }, []).get("x-pts-15")!;
    const lines = legRowReasonLines(pick).map((r) => r.text);
    expect(lines).not.toEqual(expect.arrayContaining([storedReason]));
    expect(filterRenderableReasonTexts(lines)).toEqual(lines);
  });

  it("leg-reason-builder no longer emits projected team score", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/leg-reason-builder.ts"), "utf8");
    expect(src).not.toMatch(/impliedPointsReasonPhrase/);
  });
});

describe("iphone ui fix 4 — DD/TD in Results by market", () => {
  const nurkicPick: PickLeg = {
    id: "3102530-td-1",
    gameId: "401909335",
    team: "Utah Jazz",
    opponent: "LA Clippers",
    playerId: "3102530",
    playerName: "Jusuf Nurkic",
    headshotUrl: "",
    market: "td",
    line: 1,
    probability: 0.03,
    fairPrice: 80,
    takeAt: 85,
    tags: [],
    reasons: [],
  };

  const longshot: OfficialBetRow = {
    slateDate: "2026-11-30",
    betType: "longshot",
    label: "TD YES Nurkic",
    bookie: "bet365",
    legIds: ["3102530-td-1"],
    result: "won",
    profitUnits: 9.8,
    stakeUnits: 0.2,
    publishedCombinedPrice: 50,
  };

  it("normalizes triple_double market key to td", () => {
    expect(normalizeResultsMarketKey("triple_double")).toBe("td");
    expect(normalizeResultsMarketKey("td")).toBe("td");
  });

  it("extra single-leg longshot counts under td", () => {
    const graded = new Map<string, GradedProjectionLeg>([
      [
        "3102530-td-1",
        {
          id: "3102530-td-1",
          slateDate: "2026-11-30",
          playerId: "3102530",
          playerName: "Jusuf Nurkic",
          market: "td",
          line: 1,
          probability: 0.03,
          result: "won",
          tags: [],
        },
      ],
    ]);
    const rows = valueLegRowsFromExtraSingleLegBets(
      [longshot],
      graded,
      new Map([["3102530-td-1", "won"]]),
      [nurkicPick]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.market).toBe("td");
    expect(rows[0]!.stakeUnits).toBe(0.2);
    const slice = buildResultsSlice({
      officialLegs: [],
      officialBets: [longshot],
      valueLegRows: rows,
      gradedLegs: [...graded.values()],
    });
    expect(slice.valueLegs.byMarket.td?.won).toBe(1);
    expect(slice.valueLegs.byMarket.dd?.legs ?? 0).toBe(0);
    expect(milestoneMarketEmptyCopy("dd", { legs: 0 })).toBe("No settled legs yet");
  });

  /**
   * @vitest-environment jsdom
   */
  it("Results shows dd/td rows and longshot in Other bets", async () => {
    const graded = [
      {
        id: "3102530-td-1",
        slateDate: "2026-11-30",
        playerId: "3102530",
        playerName: "Jusuf Nurkic",
        market: "td",
        line: 1,
        probability: 0.03,
        result: "won",
        tags: [],
      },
    ] as GradedProjectionLeg[];
    const rows = valueLegRowsFromExtraSingleLegBets(
      [longshot],
      new Map(graded.map((g) => [g.id, g])),
      new Map([["3102530-td-1", "won"]]),
      [nurkicPick]
    );
    const mainStub: OfficialBetRow = {
      slateDate: "2026-11-29",
      betType: "mainPlay",
      label: "Main Play",
      bookie: "bet365",
      legIds: ["a", "b", "c"],
      result: "won",
      profitUnits: 1,
      stakeUnits: 1,
      publishedCombinedPrice: 3,
    };
    const slice = buildResultsSlice({
      officialLegs: [],
      officialBets: [mainStub, longshot],
      valueLegRows: rows,
      gradedLegs: graded,
      picksTabLegRows: [
        {
          id: "3102530-td-1",
          slateDate: "2026-11-30",
          playerName: "Jusuf Nurkic",
          market: "td",
          line: 1,
          result: "won",
          price: 50,
          bookie: "bet365",
          rung: "lowest",
          angle: "Other",
        },
      ],
    });
    const entries = sortedByMarketEntries(slice.picksTab!.byMarket);
    expect(entries.some(([m]) => m === "dd")).toBe(true);
    expect(entries.some(([m]) => m === "td")).toBe(true);

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(ResultsScreen, {
          data: {
            results: slice,
          } as unknown as DataBundle,
        })
      );
    });
    expect(host.querySelector("[data-results='singles-by-market']")?.textContent).toMatch(/td/i);
    expect(host.querySelector("[data-market='dd']")?.textContent).toMatch(/No settled legs yet/);
    expect(host.textContent).toMatch(/Nurkic|TD YES|50/i);
    root.unmount();
    host.remove();
  });
});

describe("iphone ui fix 5 — live score line", () => {
  const game: SlateGame = {
    id: "g1",
    startTime: "2026-11-30T00:00Z",
    startTimeSydney: "11:00 am",
    homeTeam: "Golden State Warriors",
    awayTeam: "Los Angeles Clippers",
    homeTeamId: "9",
    awayTeamId: "12",
    status: "live",
  };

  it("formats clock with OT and quarter detail", () => {
    expect(formatLiveGameClockLabel("1:45", 5)).toBe("OT1 1:45");
    expect(formatLiveGameClockLabel("Q4 2:31", 4)).toBe("Q4 2:31");
  });

  it("formats full scoreboard without truncation helpers", () => {
    const line = formatLiveGameScoreboardLine(
      {
        gameId: "g1",
        phase: "live",
        status: "live",
        awayAbbrev: "LAC",
        homeAbbrev: "GSW",
        awayScore: 103,
        homeScore: 103,
        statusDetail: "Q4 2:31",
        period: 4,
      } satisfies LiveGameBoard,
      game
    );
    expect(line).toBe("LAC 103–103 GSW · Q4 2:31");
  });

  /**
   * @vitest-environment jsdom
   */
  it("leg row renders full live score at 375px", async () => {
    const leg: PickLeg = {
      id: "l1",
      gameId: "g1",
      team: "LA Clippers",
      opponent: "Golden State Warriors",
      playerId: "1",
      playerName: "Player",
      headshotUrl: "",
      market: "pts",
      line: 10,
      probability: 0.5,
      fairPrice: 2,
      takeAt: 2.1,
      tags: [],
      reasons: [],
    };
    const slate: SlateGame[] = [game];
    const host = document.createElement("div");
    host.style.width = "375px";
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(MultiLegRow, {
          leg,
          injuries: [],
          picks: [leg],
          slate,
          bookie: "TAB",
          onTap: () => {},
          liveView: liveView({ state: "live", actual: 6, line: 10 }),
          liveBoard: {
          gameId: "g1",
          phase: "live",
          status: "live",
          awayAbbrev: "LAC",
          homeAbbrev: "GSW",
          awayScore: 103,
          homeScore: 103,
          statusDetail: "Q4 2:31",
          period: 4,
        },
        })
      );
    });
    const status = host.querySelector("[data-testid='leg-live-game-status']");
    expect(status?.textContent).toBe("LAC 103–103 GSW · Q4 2:31");
    expect(status?.className).not.toMatch(/truncate/);
    root.unmount();
    host.remove();
  });
});