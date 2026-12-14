import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { gradeLegFromBox } from "../lib/grading";
import { liveLegView } from "../lib/live-leg";
import { legProgressRightLabel, legProgressLineCleared } from "../lib/live-leg-ui";
import { liveLegViewFromGraded, overlayGradedPickLiveViews } from "../lib/live-tracking";
import { gradingSanityChecks } from "../lib/grading-sanity-audit";
import type { GradedProjectionLeg } from "../lib/graded-leg";

const base = (market: PickLeg["market"], line = 1): PickLeg => ({
  id: "1",
  gameId: "g",
  team: "T",
  opponent: "O",
  playerId: "1",
  playerName: "X",
  headshotUrl: "",
  market,
  line,
  probability: 0.1,
  fairPrice: 10,
  takeAt: 11,
  tags: [],
  reasons: [],
});

const finalGame = { id: "g", status: "Final", startTime: "", home: "T", away: "O" } as const;

describe("Q1 void when unreliable", () => {
  it("voids q1pts when q1 missing on box", () => {
    expect(
      gradeLegFromBox(base("q1pts", 5), { minutes: 28, pts: 20, reb: 5, ast: 3, threes: 2 })
    ).toBe("void");
  });

  it("voids q1 at end of Q1 when actual unknown", () => {
    const view = liveLegView(
      base("q1pts", 5),
      { ...finalGame, status: "In Progress" },
      { playerId: "1", minutes: 10, pts: 4, reb: 1, ast: 0, threes: 0 },
      { period: 2, statusDetail: "Q2 10:00" }
    );
    expect(view.state).toBe("void");
  });
});

describe("DD/TD live + graded display", () => {
  it("DD with one category shows lost in UI, not won", () => {
    const leg = base("dd");
    const box = { playerId: "1", minutes: 32, pts: 18, reb: 6, ast: 3, threes: 1 };
    const view = liveLegView(leg, finalGame, box);
    expect(view.state).toBe("lost");
    expect(legProgressLineCleared(view)).toBe(false);
    const label = legProgressRightLabel(view);
    expect(label).toMatch(/DD:/);
    expect(label).toMatch(/✗/);
  });

  it("TD with three categories shows won", () => {
    const leg = base("td");
    const box = { playerId: "1", minutes: 34, pts: 14, reb: 12, ast: 10, threes: 0 };
    const view = liveLegView(leg, finalGame, box);
    expect(view.state).toBe("won");
    expect(legProgressRightLabel(view)).toMatch(/✓/);
  });

  it("overlay prefers gradedLegs over incorrect live ESPN view", () => {
    const leg = base("dd");
    const graded: GradedProjectionLeg = {
      id: "1",
      slateDate: "2026-12-01",
      playerId: "1",
      playerName: "X",
      gameId: "g",
      market: "dd",
      line: 1,
      result: "lost",
      actualValue: 1,
      probability: 0.1,
      fairPrice: 10,
      tags: [],
    };
    const wrongLive: import("../lib/live-leg").LiveLegView = {
      state: "won",
      actual: 1,
      line: 1,
      progress: 1,
    };
    const views = overlayGradedPickLiveViews(
      new Map([["1", wrongLive]]),
      [leg],
      [graded],
      "2026-12-01"
    );
    expect(views.get("1")?.state).toBe("lost");
    expect(liveLegViewFromGraded(leg, graded)?.progressLabel).toMatch(/DD:/);
  });
});

describe("grading_sanity audit", () => {
  it("warns on 0 wins over 25 legs", () => {
    const legs: GradedProjectionLeg[] = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      slateDate: "2026-12-01",
      playerId: "p",
      playerName: "P",
      gameId: "g",
      market: "q1pts",
      line: 5,
      result: "lost",
      actualValue: 2,
      probability: 0.5,
      fairPrice: 2,
      tags: [],
    }));
    const checks = gradingSanityChecks(legs);
    expect(checks.some((c) => c.id === "grading_sanity" && c.detail.includes("q1pts"))).toBe(
      true
    );
  });
});