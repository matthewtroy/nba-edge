/**
 * @vitest-environment jsdom
 */
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { PickLegRow } from "../src/components/PickLegRow";
import { LegProgress } from "../src/components/LegProgress";
import type { PickLeg, SlateGame } from "../lib/types";
import type { LiveLegView } from "../lib/live-leg";
import { formatBestLineForPicks } from "../lib/best-line-bookie";
import { liveViewsForLegs } from "../lib/live-tracking";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { gradePickCatalog } from "../lib/graded-leg";

const rowSrc = fs.readFileSync(
  path.join(process.cwd(), "src/components/PickLegRow.tsx"),
  "utf8"
);

const sampleLeg: PickLeg = {
  id: "t-leg",
  gameId: "g1",
  team: "A",
  opponent: "B",
  playerId: "p1",
  playerName: "Test Player",
  headshotUrl: "",
  market: "pts",
  line: 20,
  probability: 0.55,
  fairPrice: 1.85,
  takeAt: 1.9,
  tags: [],
  reasons: [],
  bookiePrices: { sportsbet: 2.05, tab: 2.1, bet365: 1.95 },
  bestPrice: 2.1,
  bestBookie: "tab",
};

function mountRow(liveView?: LiveLegView) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(
    createElement(PickLegRow, {
      leg: sampleLeg,
      injuries: [],
      myBookie: "bet365",
      onTap: () => {},
      liveView,
    })
  );
  return { host, root };
}

describe("PickLegRow picks UI", () => {
  it("source has no Your best, movement badge, or closing-price helper", () => {
    expect(rowSrc).not.toMatch(/Your best/);
    expect(rowSrc).not.toContain("LineMovementBadge");
    expect(rowSrc).not.toContain("legLineMovement");
    expect(rowSrc).not.toMatch(/Fair \{leg\.fairPrice/);
    expect(rowSrc).toContain("formatBestLineForPicks");
  });

  it("formatBestLineForPicks omits Your best suffix", () => {
    const picksOnly = formatBestLineForPicks(sampleLeg);
    expect(picksOnly).toMatch(/^TAB \$2\.10$/);
    expect(picksOnly).not.toMatch(/Your best/);
  });

  it("live pick row renders LegProgress bar", async () => {
    const live: LiveLegView = { state: "live", actual: 8, line: 20, progress: 0.4 };
    const { host, root } = mountRow(live);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    expect(host.querySelector('[data-testid="leg-progress"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="leg-progress"]')?.getAttribute("data-state")).toBe(
      "live"
    );
    root.unmount();
    host.remove();
  });

  it("settled pick row uses won/lost progress styling", async () => {
    for (const state of ["won", "lost"] as const) {
      const view: LiveLegView = {
        state,
        actual: state === "won" ? 24 : 12,
        line: 20,
        progress: null,
      };
      const { host, root } = mountRow(view);
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const bar = host.querySelector('[data-testid="leg-progress"]');
      expect(bar?.getAttribute("data-state")).toBe(state);
      const right = host.querySelector('[data-testid="leg-progress-right"]')?.textContent ?? "";
      expect(right).toMatch(state === "won" ? /✓/ : /✗/);
      root.unmount();
      host.remove();
    }
  });

  it("DNP void row shows VOID in progress label", async () => {
    const view: LiveLegView = { state: "void", actual: null, line: 20, progress: null };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((r) => {
      root.render(createElement(LegProgress, { view }));
      requestAnimationFrame(() => r());
    });
    expect(host.querySelector('[data-testid="leg-progress-right"]')?.textContent).toBe("VOID");
    root.unmount();
    host.remove();
  });
});

describe("picks settled from results gradedLegs", () => {
  const FIX = path.join(process.cwd(), "tests/fixtures/playbook-2026-12-01");
  const bundle = loadPlaybookFixture(FIX, "2026-12-01");
  const picks = applyPlaybookFixture(bundle, FIX);
  const slate = bundle.slate as SlateGame[];

  it("yesterday picks overlay gradedLegs so pending ESPN views settle", () => {
    const sample = picks.filter((p) => p.bookiePrices && Object.keys(p.bookiePrices).length > 0).slice(0, 24);
    expect(sample.length).toBeGreaterThan(10);
    const boxesByGame = new Map<string, Map<string, { playerId: string; minutes: number; pts: number; reb: number; ast: number; threes: number }>>();
    for (const leg of sample) {
      if (!boxesByGame.has(leg.gameId)) boxesByGame.set(leg.gameId, new Map());
      const mins = Number(leg.playerId.slice(-1)) % 3 === 0 ? 0 : 32;
      const pts = mins === 0 ? 0 : leg.line + (Number(leg.playerId.slice(-1)) % 2 === 0 ? 2 : -2);
      boxesByGame.get(leg.gameId)!.set(leg.playerId, {
        playerId: leg.playerId,
        minutes: mins,
        pts,
        reb: 0,
        ast: 0,
        threes: 0,
      });
    }
  const finalSlate = slate.map((g) =>
      sample.some((p) => p.gameId === g.id) ? { ...g, status: "final" as const } : g
    );
    const graded = gradePickCatalog(sample, "2026-12-01", boxesByGame);
    expect(graded.every((g) => g.result !== "pending")).toBe(true);

    const espnViews = liveViewsForLegs(sample, finalSlate, null);
    const withGraded = liveViewsForLegs(sample, finalSlate, null, {
      slateDate: "2026-12-01",
      gradedLegs: graded,
    });
    const pendingBefore = [...espnViews.values()].filter((v) => v.state === "pending").length;
    expect(pendingBefore).toBeGreaterThan(0);
    expect([...withGraded.values()].every((v) => v.state !== "pending")).toBe(true);
    for (const g of graded) {
      expect(withGraded.get(g.id)?.state).toBe(g.result);
    }
  });
});