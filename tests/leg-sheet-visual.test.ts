import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PickLeg } from "../lib/types";
import { LegSheet } from "../src/components/LegSheet";
import type { LiveLegView } from "../lib/live-leg";
import {
  formatLegSheetEdgePct,
  formatLegSheetLastTenSummary,
  legSheetEdgeVsFairPercent,
  legSheetLastTenSummary,
} from "../lib/leg-sheet-display";
import { bookieMarketLabel } from "../lib/market-label";

const legSheetSrc = readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);

function sampleLeg(overrides: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "p1",
    gameId: "g1",
    team: "ORL",
    opponent: "BOS",
    playerId: "1",
    playerName: "Paolo Banchero",
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.55,
    tags: [],
    reasons: ["Strong recent form", "Favorable matchup", "High minutes", "Extra angle"],
    bookiePrices: { Ladbrokes: 1.85, TAB: 1.8 },
    bestBookie: "Ladbrokes",
    bestPrice: 1.85,
    recentTenVsLine: ["hit", "hit", "miss", "hit", "hit", "hit", "hit", "miss", "hit", "hit"],
    lastTenStatValues: [20, 18, 12, 22, 19, 21, 17, 14, 23, 18],
    ...overrides,
  };
}

describe("leg sheet display helpers", () => {
  it("formats edge percent vs fair", () => {
    const pct = legSheetEdgeVsFairPercent(1.65, 1.5);
    expect(pct).toBeCloseTo(10, 5);
    expect(formatLegSheetEdgePct(pct)).toBe("+10%");
    expect(formatLegSheetEdgePct(-5.2)).toBe("-5.2%");
  });

  it("summarises last 10 hits and average", () => {
    const summary = legSheetLastTenSummary(
      ["hit", "hit", "miss", "hit", "hit", "hit", "hit", "miss", "hit", "hit"],
      [20, 18, 12, 22, 19, 21, 17, 14, 23, 18]
    );
    expect(summary.hits).toBe(8);
    expect(formatLegSheetLastTenSummary(summary)).toBe("Hit 8/10 · avg 18.4");
  });
});

describe("leg sheet visual layout (source)", () => {
  it("overview fits 390×844 with tabs: hero → why, last 10 on Stats only", () => {
    const tabs = legSheetSrc.indexOf('data-testid="leg-sheet-tabs"');
    const hero = legSheetSrc.indexOf('data-testid="leg-sheet-hero"');
    const why = legSheetSrc.indexOf('data-testid="leg-sheet-why"');
    expect(tabs).toBeGreaterThan(-1);
    expect(hero).toBeGreaterThan(tabs);
    expect(why).toBeGreaterThan(hero);
    expect(legSheetSrc).toContain("LegSheetStats");
    expect(legSheetSrc).not.toContain('data-testid="leg-sheet-last10"');
    expect(legSheetSrc).toContain("bookieMarketLabel");
    expect(legSheetSrc).toContain('data-testid="leg-sheet-headline"');
    expect(legSheetSrc).toContain('data-testid="leg-sheet-edge-pill"');
    expect(legSheetSrc).toContain("BestLineBookieChip");
    expect(legSheetSrc).not.toContain("PriceVsFairLine");
    expect(legSheetSrc).not.toContain("LineMovementBadge");
    expect(legSheetSrc).not.toContain("leg-sheet-tier-line");
    expect(legSheetSrc).not.toContain("leg-sheet-rule-chip");
    expect(legSheetSrc).toContain("leg-sheet-panel-390");
    expect(legSheetSrc).toMatch(/sm:max-w-\[560px\]/);
  });

  it("avoids sheet body scroll on phone portrait overview", () => {
    expect(legSheetSrc).toMatch(/overflow-x-hidden/);
    expect(legSheetSrc).toMatch(/leg-sheet-panel-390/);
    expect(legSheetSrc).not.toMatch(/leg-sheet-panel-390[\s\S]*overflow-y-auto/);
    expect(legSheetSrc).not.toMatch(/min-w-\[(?:5[6-9]|[6-9]\d|\d{3,})px\]/);
  });
});

describe("leg sheet visual (jsdom)", () => {
  let root: Root;
  let host: HTMLDivElement;

  function sheetRoot(): ParentNode {
    return document.body;
  }

  function mount(
    leg: PickLeg,
    opts?: { liveView?: LiveLegView; onSelectLeg?: (l: PickLeg) => void; picks?: PickLeg[] }
  ) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(
      createElement(LegSheet, {
        leg,
        picks: opts?.picks ?? [leg],
        liveView: opts?.liveView,
        onClose: () => {},
        onSelectLeg: opts?.onSelectLeg,
      })
    );
    return sheetRoot();
  }

  function unmountSheet() {
    root.unmount();
    host.remove();
    document.querySelectorAll("[data-testid='leg-sheet']").forEach((n) => n.remove());
  }

  /**
   * @vitest-environment jsdom
   */
  it("hero headline uses bookie over label", async () => {
    const leg = sampleLeg();
    const h = mount(leg);
    await act(async () => {});
    const headline = h.querySelector("[data-testid='leg-sheet-headline']");
    expect(headline?.textContent ?? "").toContain(bookieMarketLabel(leg.market, leg.line));
    unmountSheet();
  });

  /**
   * @vitest-environment jsdom
   */
  it("shows progress for live and settled legs", async () => {
    const leg = sampleLeg();
    const live: LiveLegView = { state: "live", actual: 10, line: 15, progress: 0.4 };
    const h = mount(leg, { liveView: live });
    await act(async () => {});
    expect(h.querySelector("[data-testid='leg-progress']")).not.toBeNull();
    unmountSheet();

    const settled: LiveLegView = { state: "won", actual: 18, line: 15, progress: 1 };
    const h2 = mount(leg, { liveView: settled });
    await act(async () => {});
    expect(h2.querySelector("[data-testid='leg-progress'][data-state='won']")).not.toBeNull();
    unmountSheet();
  });

  /**
   * @vitest-environment jsdom
   */
  it("updates hero headline when rung changes", async () => {
    const picks: PickLeg[] = [
      sampleLeg({ id: "a", line: 14 }),
      sampleLeg({ id: "b", line: 15 }),
      sampleLeg({ id: "c", line: 16 }),
    ];
    let current = picks[1]!;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const rerender = (leg: PickLeg) => {
      root.render(
        createElement(LegSheet, {
          leg,
          picks,
          onClose: () => {},
          onSelectLeg: (l) => {
            current = l;
            rerender(l);
          },
        })
      );
    };
    rerender(current);
    await act(async () => {});
    const sheet = sheetRoot();
    expect(sheet.querySelector("[data-testid='leg-sheet-headline']")?.textContent ?? "").toContain(
      "Over 14.5"
    );
    const next = sheet.querySelector("[data-testid='leg-rung-next']") as HTMLButtonElement;
    next?.click();
    await act(async () => {});
    expect(sheet.querySelector("[data-testid='leg-sheet-headline']")?.textContent ?? "").toContain(
      "Over 15.5"
    );
    unmountSheet();
  });
});