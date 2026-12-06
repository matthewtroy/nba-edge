import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { MultiBet, PickLeg } from "../lib/types";
import { MultiCard } from "../src/components/MultiCard";
import { MultiLegRow } from "../src/components/MultiLegRow";
import { LegSheet } from "../src/components/LegSheet";
import { tierCardShellClass } from "../lib/tier-materials";

const statsUi = fs.readFileSync(
  path.join(process.cwd(), "src/components/LegSheetStats.tsx"),
  "utf8"
);

function stubLeg(id: string, tier?: PickLeg["legTier"]): PickLeg {
  return {
    id,
    gameId: "g1",
    team: "ORL",
    opponent: "BOS",
    playerId: id,
    playerName: `Player ${id}`,
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.55,
    tags: [],
    reasons: [{ type: "form", text: "Hit this line in 7 of last 10" }],
    bookiePrices: { Ladbrokes: 1.85 },
    bestBookie: "Ladbrokes",
    bestPrice: 1.85,
    ...(tier !== undefined ? { legTier: tier } : {}),
  };
}

describe("card tier UI polish", () => {
  it("untiered-leg card renders neutral outline", async () => {
    const l1 = stubLeg("l1", "diamond");
    const l2 = stubLeg("l2", "none");
    const multi: MultiBet = {
      type: "q1Multi",
      label: "Q1 Multi",
      legs: [l1.id, l2.id],
      cardTier: "diamond",
    };
    const picksById = new Map([
      [l1.id, l1],
      [l2.id, l2],
    ]);

    /**
     * @vitest-environment jsdom
     */
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(MultiCard, {
          multi,
          picksById,
          injuries: [],
          lockedBookie: "Ladbrokes",
          onLegTap: () => {},
          onCopy: () => {},
        })
      );
    });

    const section = host.querySelector("section");
    expect(section?.getAttribute("data-card-tier")).toBeFalsy();
    expect(section?.className ?? "").not.toMatch(/tier-card-shell--/);
    expect(tierCardShellClass(null)).toBe("");

    root.unmount();
    host.remove();
  });

  /**
   * @vitest-environment jsdom
   */
  it("card leg reasoning has no vs fair text", async () => {
    const leg = stubLeg("l1");
    leg.reasons = [
      { type: "form", text: "Hit this line in 7 of last 10" },
      { type: "price", text: "-15.6% vs fair" },
    ];

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(MultiLegRow, {
          leg,
          injuries: [],
          picks: [leg],
          bookie: "Ladbrokes",
          onTap: () => {},
        })
      );
    });

    const row = host.querySelector("[data-testid='leg-row']");
    const textCol = row?.querySelector(".tier-leg-text-col")?.textContent ?? "";
    expect(textCol).not.toMatch(/vs fair/i);
    expect(host.querySelector("[data-testid='leg-edge-badge']")?.textContent).toMatch(
      /vs fair/i
    );

    root.unmount();
    host.remove();
  });

  it("leg sheet has no Averages section", () => {
    expect(statsUi).not.toMatch(/\bAverages\b/);
    expect(statsUi).not.toContain("leg-sheet-stats-splits");
  });

  /**
   * @vitest-environment jsdom
   */
  it("leg sheet DOM has no Averages heading", async () => {
    const leg = stubLeg("l1");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(LegSheet, {
          leg,
          picks: [leg],
          onClose: () => {},
        })
      );
    });

    expect(document.body.textContent ?? "").not.toMatch(/\bAverages\b/);

    root.unmount();
    host.remove();
    document.querySelectorAll("[data-testid='leg-sheet']").forEach((n) => n.remove());
  });
});