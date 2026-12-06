/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { InjuryEntry, SlateGame } from "../lib/types";
import {
  INJURIES_TAB_SEEN_STORAGE_KEY,
  buildInjuriesTabSeenSnapshot,
  injuriesTabScopeKey,
  readInjuriesTabSeenSnapshot,
  unseenInjuryHighlights,
  type InjuryPanelContext,
} from "../lib/injuries-tab-seen";
import { injuryWhatsNewItems } from "../lib/injuries-whats-new";
import { InjuriesScreen } from "../src/screens/InjuriesScreen";
import fs from "fs";
import path from "path";

const gameToday: SlateGame = {
  id: "g-today",
  startTime: "2026-12-05T00:00:00.000Z",
  startTimeSydney: "11:00 am",
  homeTeam: "Boston Celtics",
  awayTeam: "New York Knicks",
  homeTeamId: "2",
  awayTeamId: "18",
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

const gameNext: SlateGame = {
  id: "g-next",
  startTime: "2026-12-06T01:00:00.000Z",
  startTimeSydney: "12:00 pm",
  homeTeam: "Los Angeles Lakers",
  awayTeam: "Phoenix Suns",
  homeTeamId: "13",
  awayTeamId: "21",
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

function inj(overrides: Partial<InjuryEntry>): InjuryEntry {
  return {
    playerId: "p1",
    playerName: "Jayson Tatum",
    teamId: "2",
    teamName: "Boston Celtics",
    gameId: "g-today",
    status: "Out",
    source: "test",
    updatedAt: "2026-12-05T01:00:00.000Z",
    statusChangedAt: "2026-12-05T08:02:00.000Z",
    ...overrides,
  };
}

function panelCtx(input: {
  todayInjuries: InjuryEntry[];
  nextInjuries?: InjuryEntry[];
}): InjuryPanelContext {
  return {
    todayDate: "2026-12-05",
    tomorrowDate: "2026-12-06",
    today: {
      slate: [gameToday],
      injuries: input.todayInjuries,
      picks: [],
    },
    next: input.nextInjuries
      ? { slate: [gameNext], injuries: input.nextInjuries, picks: [] }
      : {
          slate: [gameNext],
          injuries: [],
          picks: [],
        },
    now: new Date("2026-12-05T12:00:00.000Z"),
    logsByPlayer: new Map(),
    teamPlayerIdsByTeam: new Map(),
    namesByPlayer: new Map(),
    positionByPlayer: new Map(),
  };
}

describe("injuries what's new", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("badge count equals what's new list length", () => {
    const scope = injuriesTabScopeKey("2026-12-05", "2026-12-06");
    const ctx1 = panelCtx({
      todayInjuries: [inj({ status: "Questionable", statusChangedAt: "2026-12-05T01:00:00.000Z" })],
    });
    localStorage.setItem(
      INJURIES_TAB_SEEN_STORAGE_KEY,
      JSON.stringify(buildInjuriesTabSeenSnapshot(scope, ctx1))
    );
    const ctx2 = panelCtx({
      todayInjuries: [
        inj({ status: "Out", statusChangedAt: "2026-12-05T08:02:00.000Z" }),
        inj({
          playerId: "lebron",
          playerName: "LeBron James",
          teamId: "13",
          teamName: "Los Angeles Lakers",
          gameId: "g-next",
          status: "Doubtful",
          statusChangedAt: "2026-12-05T09:00:00.000Z",
        }),
      ],
      nextInjuries: [
        inj({
          playerId: "lebron",
          playerName: "LeBron James",
          teamId: "13",
          teamName: "Los Angeles Lakers",
          gameId: "g-next",
          status: "Doubtful",
          statusChangedAt: "2026-12-05T09:00:00.000Z",
        }),
      ],
    });
    const snap = readInjuriesTabSeenSnapshot(scope);
    const highlights = unseenInjuryHighlights(snap, ctx2);
    const whatsNew = injuryWhatsNewItems(highlights, ctx2, "Australia/Sydney");
    expect(highlights).toHaveLength(whatsNew.length);
    expect(highlights.length).toBeGreaterThanOrEqual(2);
  });

  it("lists next-slate changes in what's new while today slate is selected", () => {
    const scope = injuriesTabScopeKey("2026-12-05", "2026-12-06");
    const ctx1 = panelCtx({ todayInjuries: [], nextInjuries: [] });
    localStorage.setItem(
      INJURIES_TAB_SEEN_STORAGE_KEY,
      JSON.stringify(buildInjuriesTabSeenSnapshot(scope, ctx1))
    );
    const nextOnly = inj({
      playerId: "lebron",
      playerName: "LeBron James",
      teamId: "13",
      teamName: "Los Angeles Lakers",
      gameId: "g-next",
      status: "Out",
      statusChangedAt: "2026-12-05T09:00:00.000Z",
    });
    const ctx2 = panelCtx({ todayInjuries: [nextOnly], nextInjuries: [nextOnly] });
    const highlights = unseenInjuryHighlights(readInjuriesTabSeenSnapshot(scope), ctx2);
    const whatsNew = injuryWhatsNewItems(highlights, ctx2, "Australia/Sydney");
    expect(whatsNew.some((w) => w.slateDate === "2026-12-06" && w.primaryLine.includes("James"))).toBe(
      true
    );

    const html = renderToStaticMarkup(
      createElement(InjuriesScreen, {
        data: {
          index: null,
          selectedDate: "2026-12-05",
          slate: [gameToday],
          injuries: [],
          picks: [],
          multis: [],
          multisNotBuilt: [],
          officialCard: null,
          meta: { lastUpdated: "", sources: {}, slateSize: 1 },
          history: { legs: [], multis: [], calibration: [] },
          results: null,
          gameLogCache: null,
          loading: false,
        },
        slateDate: "2026-12-05",
        todayDate: "2026-12-05",
        tomorrowDate: "2026-12-06",
        viewerTodayYmd: "2026-12-05",
        onSlateDateChange: () => {},
        whatsNew,
      })
    );
    expect(html).toContain("data-testid=\"injuries-whats-new\"");
    expect(html).toContain("James");
    expect(html).not.toContain("data-unseen");
  });

  it("marks injuries seen on tab leave, not on open", () => {
    const hookSrc = fs.readFileSync(
      path.join(process.cwd(), "src/hooks/useInjuriesTabUnseen.ts"),
      "utf8"
    );
    expect(hookSrc).not.toMatch(/if \(!input\.injuriesTabOpen\) return;\s*markSeen\(\)/);
    expect(hookSrc).toContain("wasOpenRef");
  });
});