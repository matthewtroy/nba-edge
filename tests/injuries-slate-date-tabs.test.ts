/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "fs";
import path from "path";
import type { InjuryEntry, SlateGame } from "../lib/types";
import {
  groupInjuryBlocksByGame,
  standaloneInjuryBlocks,
} from "../lib/injuries-standalone";
import {
  INJURIES_TAB_SEEN_STORAGE_KEY,
  buildInjuriesTabSeenSnapshot,
  injuriesTabScopeKey,
  readInjuriesTabSeenSnapshot,
  unseenInjuryCount,
  type InjuryPanelContext,
} from "../lib/injuries-tab-seen";
import { InjuriesScreen } from "../src/screens/InjuriesScreen";

function game(overrides: Partial<SlateGame> & Pick<SlateGame, "id">): SlateGame {
  return {
    startTime: "2026-12-05T00:00:00.000Z",
    startTimeSydney: "11:00 am",
    homeTeam: "Home",
    awayTeam: "Away",
    homeTeamId: "1",
    awayTeamId: "2",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
    ...overrides,
  };
}

function inj(overrides: Partial<InjuryEntry>): InjuryEntry {
  return {
    playerId: "p1",
    playerName: "Player One",
    teamId: "1",
    teamName: "Home",
    gameId: "g1",
    status: "Out",
    source: "test",
    updatedAt: "2026-12-05T01:00:00.000Z",
    statusChangedAt: "2026-12-05T01:00:00.000Z",
    ...overrides,
  };
}

function dataShell(slate: SlateGame[], injuries: InjuryEntry[], selectedDate: string) {
  return {
    index: null,
    selectedDate,
    slate,
    injuries,
    picks: [],
    multis: [],
    multisNotBuilt: [],
    officialCard: null,
    meta: { lastUpdated: "", sources: {}, slateSize: slate.length },
    history: { legs: [], multis: [], calibration: [] },
    results: null,
    gameLogCache: null,
    loading: false,
  };
}

describe("Injuries slate date tabs", () => {
  it("InjuriesScreen uses DateSwitcher like Picks", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/screens/InjuriesScreen.tsx"),
      "utf8"
    );
    expect(src).toContain("<DateSwitcher");
    expect(src).toContain("onSlateDateChange");
    expect(src).toContain("injury-game-group");
  });

  it("selecting a date shows only that slate's teams", () => {
    const todaySlate = [
      game({
        id: "g-today",
        startTime: "2026-12-05T00:00:00.000Z",
        homeTeam: "Boston Celtics",
        awayTeam: "New York Knicks",
        homeTeamId: "2",
        awayTeamId: "18",
      }),
    ];
    const nextSlate = [
      game({
        id: "g-next",
        startTime: "2026-12-06T01:00:00.000Z",
        homeTeam: "Los Angeles Lakers",
        awayTeam: "Phoenix Suns",
        homeTeamId: "13",
        awayTeamId: "21",
      }),
    ];
    const todayInjuries = [
      inj({
        playerId: "tatum",
        playerName: "Jayson Tatum",
        teamId: "2",
        teamName: "Boston Celtics",
        gameId: "g-today",
        status: "Out",
      }),
      inj({
        playerId: "off-slate",
        playerName: "Off Slate Star",
        teamId: "5",
        teamName: "Chicago Bulls",
        gameId: "other",
        status: "Out",
      }),
    ];
    const nextInjuries = [
      inj({
        playerId: "lebron",
        playerName: "LeBron James",
        teamId: "13",
        teamName: "Los Angeles Lakers",
        gameId: "g-next",
        status: "Doubtful",
      }),
    ];

    const todayBlocks = standaloneInjuryBlocks({
      today: { slate: todaySlate, injuries: todayInjuries },
      next: null,
      now: new Date("2026-12-04T12:00:00.000Z"),
    });
    expect(todayBlocks.map((b) => b.teamName)).toEqual(["Boston Celtics"]);
    expect(todayBlocks.flatMap((b) => b.injuries.map((i) => i.playerName))).toEqual([
      "Jayson Tatum",
    ]);

    const nextBlocks = standaloneInjuryBlocks({
      today: { slate: nextSlate, injuries: nextInjuries },
      next: null,
      now: new Date("2026-12-04T12:00:00.000Z"),
    });
    expect(nextBlocks.map((b) => b.teamName)).toEqual(["Los Angeles Lakers"]);

    const htmlToday = renderToStaticMarkup(
      createElement(InjuriesScreen, {
        data: dataShell(todaySlate, todayInjuries, "2026-12-05"),
        slateDate: "2026-12-05",
        todayDate: "2026-12-05",
        tomorrowDate: "2026-12-06",
        viewerTodayYmd: "2026-12-05",
        onSlateDateChange: () => {},
      })
    );
    expect(htmlToday).toContain("data-testid=\"date-switcher\"");
    expect(htmlToday).toContain("data-testid=\"injury-game-group\"");
    expect(htmlToday).toContain("Jayson Tatum");
    expect(htmlToday).toContain("Celtics");
    expect(htmlToday).not.toContain("LeBron James");
    expect(htmlToday).not.toContain("Off Slate Star");
    expect(htmlToday).not.toContain("Chicago Bulls");

    const htmlNext = renderToStaticMarkup(
      createElement(InjuriesScreen, {
        data: dataShell(nextSlate, nextInjuries, "2026-12-06"),
        slateDate: "2026-12-06",
        todayDate: "2026-12-05",
        tomorrowDate: "2026-12-06",
        viewerTodayYmd: "2026-12-05",
        onSlateDateChange: () => {},
      })
    );
    expect(htmlNext).toContain("LeBron James");
    expect(htmlNext).not.toContain("Jayson Tatum");
  });

  it("groups teams under Away @ Home tip headers", () => {
    const slate = [
      game({
        id: "g1",
        startTime: "2026-12-05T01:00:00.000Z",
        homeTeam: "Boston Celtics",
        awayTeam: "New York Knicks",
        homeTeamId: "2",
        awayTeamId: "18",
      }),
    ];
    const injuries = [
      inj({
        playerId: "a",
        playerName: "Away Out",
        teamId: "18",
        teamName: "New York Knicks",
        gameId: "g1",
      }),
      inj({
        playerId: "h",
        playerName: "Home Out",
        teamId: "2",
        teamName: "Boston Celtics",
        gameId: "g1",
      }),
    ];
    const blocks = standaloneInjuryBlocks({
      today: { slate, injuries },
      now: new Date("2026-12-04T12:00:00.000Z"),
    });
    const groups = groupInjuryBlocksByGame(blocks, slate);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.awayTeam).toBe("New York Knicks");
    expect(groups[0]!.homeTeam).toBe("Boston Celtics");
    expect(groups[0]!.teams.map((t) => t.teamName)).toEqual([
      "New York Knicks",
      "Boston Celtics",
    ]);
  });
});

describe("Injuries tab badge slate scope", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function ctx(input: {
    slate: SlateGame[];
    injuries: InjuryEntry[];
    next?: { slate: SlateGame[]; injuries: InjuryEntry[] } | null;
  }): InjuryPanelContext {
    return {
      todayDate: "2026-12-05",
      tomorrowDate: "2026-12-06",
      today: {
        slate: input.slate,
        injuries: input.injuries,
        picks: [],
      },
      next: input.next
        ? { slate: input.next.slate, injuries: input.next.injuries, picks: [] }
        : null,
      now: new Date("2026-12-05T12:00:00.000Z"),
      logsByPlayer: new Map(),
      teamPlayerIdsByTeam: new Map(),
      namesByPlayer: new Map(),
      positionByPlayer: new Map(),
    };
  }

  it("badge ignores injury changes for teams not on today/next slates", () => {
    const slate = [
      game({
        id: "g1",
        homeTeamId: "1",
        awayTeamId: "2",
        homeTeam: "Home",
        awayTeam: "Away",
      }),
    ];
    const onSlate = inj({
      playerId: "on",
      playerName: "On Slate",
      teamId: "1",
      teamName: "Home",
      gameId: "g1",
      status: "Questionable",
      statusChangedAt: "2026-12-05T01:00:00.000Z",
    });
    const offSlate = inj({
      playerId: "off",
      playerName: "Off League",
      teamId: "99",
      teamName: "Idle Team",
      gameId: "gx",
      status: "Questionable",
      statusChangedAt: "2026-12-05T01:00:00.000Z",
    });
    const scope = injuriesTabScopeKey("2026-12-05", "2026-12-06");
    const snap = buildInjuriesTabSeenSnapshot(
      scope,
      ctx({ slate, injuries: [onSlate, offSlate] })
    );
    localStorage.setItem(INJURIES_TAB_SEEN_STORAGE_KEY, JSON.stringify(snap));

    const changed = ctx({
      slate,
      injuries: [
        { ...onSlate, status: "Out", statusChangedAt: "2026-12-05T03:00:00.000Z" },
        { ...offSlate, status: "Out", statusChangedAt: "2026-12-05T03:00:00.000Z" },
      ],
    });
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), changed)).toBe(1);

    const onlyOff = ctx({
      slate,
      injuries: [
        onSlate,
        { ...offSlate, status: "Out", statusChangedAt: "2026-12-05T04:00:00.000Z" },
      ],
    });
    localStorage.setItem(
      INJURIES_TAB_SEEN_STORAGE_KEY,
      JSON.stringify(buildInjuriesTabSeenSnapshot(scope, ctx({ slate, injuries: [onSlate, offSlate] })))
    );
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), onlyOff)).toBe(0);
  });
});
