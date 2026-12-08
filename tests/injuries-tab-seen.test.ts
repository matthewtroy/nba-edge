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
  INJURIES_TAB_SEEN_STORAGE_KEY,
  buildInjuriesTabSeenSnapshot,
  injuriesTabScopeKey,
  markInjuriesTabSeen,
  readInjuriesTabSeenSnapshot,
  unseenInjuryCount,
  type InjuryPanelContext,
} from "../lib/injuries-tab-seen";
import { TabBar } from "../src/components/TabBar";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-12-05T00:00:00.000Z",
  startTimeSydney: "11:00 am",
  homeTeam: "Home",
  awayTeam: "Away",
  homeTeamId: "1",
  awayTeamId: "2",
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

function baseInj(overrides: Partial<InjuryEntry> = {}): InjuryEntry {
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
    teammateEffects: [{ playerId: "b1", playerName: "Ben", stat: "pts", delta: 4 }],
    ...overrides,
  };
}

function emptyCtx(injuries: InjuryEntry[]): InjuryPanelContext {
  return {
    todayDate: "2026-12-05",
    tomorrowDate: null,
    today: {
      slate: [game],
      injuries,
      picks: [],
    },
    next: null,
    now: new Date("2026-12-05T12:00:00.000Z"),
    logsByPlayer: new Map(),
    teamPlayerIdsByTeam: new Map([["1", ["p1", "b1"]]]),
    namesByPlayer: new Map(),
    positionByPlayer: new Map(),
  };
}

describe("injuries tab seen", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("counts status change since last snapshot", () => {
    const scope = injuriesTabScopeKey("2026-12-05", null);
    const ctx1 = emptyCtx([baseInj({ status: "Questionable", statusChangedAt: "2026-12-05T01:00:00.000Z" })]);
    const snap = buildInjuriesTabSeenSnapshot(scope, ctx1);
    localStorage.setItem(INJURIES_TAB_SEEN_STORAGE_KEY, JSON.stringify(snap));

    const ctx2 = emptyCtx([baseInj({ status: "Out", statusChangedAt: "2026-12-05T02:00:00.000Z" })]);
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), ctx2)).toBe(1);
  });

  it("marks seen and clears unseen count", () => {
    const scope = injuriesTabScopeKey("2026-12-05", null);
    const ctx1 = emptyCtx([baseInj({ status: "Questionable", statusChangedAt: "2026-12-05T01:00:00.000Z" })]);
    localStorage.setItem(
      INJURIES_TAB_SEEN_STORAGE_KEY,
      JSON.stringify(buildInjuriesTabSeenSnapshot(scope, ctx1))
    );
    const ctx2 = emptyCtx([baseInj({ status: "Out", statusChangedAt: "2026-12-05T02:00:00.000Z" })]);
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), ctx2)).toBe(1);
    markInjuriesTabSeen(scope, ctx2);
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), ctx2)).toBe(0);
  });

  it("ignores beneficiary-only updates when status unchanged", () => {
    const scope = injuriesTabScopeKey("2026-12-05", null);
    const ctx1 = emptyCtx([
      baseInj({ status: "Questionable", teammateEffects: [], statusChangedAt: "2026-12-05T01:00:00.000Z" }),
    ]);
    localStorage.setItem(
      INJURIES_TAB_SEEN_STORAGE_KEY,
      JSON.stringify(buildInjuriesTabSeenSnapshot(scope, ctx1))
    );
    const ctx2 = emptyCtx([
      baseInj({
        status: "Questionable",
        statusChangedAt: "2026-12-05T01:00:00.000Z",
        teammateEffects: [{ playerId: "b1", playerName: "Ben", stat: "pts", delta: 4 }],
      }),
    ]);
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), ctx2)).toBe(0);
  });

  it("reads and writes localStorage with try/catch safety", () => {
    const scope = injuriesTabScopeKey("2026-12-05", null);
    const ctx = emptyCtx([baseInj()]);
    markInjuriesTabSeen(scope, ctx);
    expect(readInjuriesTabSeenSnapshot(scope)?.rows["p1:g1"]?.status).toBe("Out");
  });
});

describe("injuries tab bar badge", () => {
  it("shows red count on Injuries and hides at zero", () => {
    const withBadge = renderToStaticMarkup(
      createElement(TabBar, { active: "today", onChange: () => {}, injuriesUnseenCount: 3 })
    );
    expect(withBadge).toContain("data-testid=\"injuries-tab-badge\"");
    expect(withBadge).toMatch(/red-500/);
    expect(withBadge).toContain(">3<");

    const none = renderToStaticMarkup(
      createElement(TabBar, { active: "today", onChange: () => {}, injuriesUnseenCount: 0 })
    );
    expect(none).not.toContain("injuries-tab-badge");
  });
});

describe("Before the News UI removed", () => {
  it("Home and Picks screens do not render BeforeTheNews", () => {
    for (const file of ["TodayScreen.tsx", "PicksScreen.tsx"]) {
      const src = fs.readFileSync(path.join(process.cwd(), "src/screens", file), "utf8");
      expect(src).not.toContain("BeforeTheNews");
      expect(src).not.toContain("before-the-news");
    }
    expect(fs.existsSync(path.join(process.cwd(), "src/components/BeforeTheNews.tsx"))).toBe(false);
  });
});