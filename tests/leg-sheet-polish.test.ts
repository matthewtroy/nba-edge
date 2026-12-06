import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { PickLeg } from "../lib/types";
import { LegSheet } from "../src/components/LegSheet";
import {
  legReasonBulletClass,
  legReasonLineUi,
  legReasonTone,
} from "../src/lib/leg-reason-ui";

const legSheet = fs.readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);
const avatarSrc = fs.readFileSync(
  path.join(process.cwd(), "src/components/PlayerAvatar.tsx"),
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
    reasons: [
      { type: "form", text: "Hit this line in 7 of last 10" },
      { type: "angle", text: "With Powell out → +3.5 pts" },
      { type: "price", text: "Price +12% vs fair at Sportsbet" },
      { type: "roleRisk", text: "Role risk: minutes may dip" },
    ],
    bookiePrices: { Ladbrokes: 1.85 },
    bestBookie: "Ladbrokes",
    bestPrice: 1.85,
    ...overrides,
  };
}

describe("leg reason bullets and tones", () => {
  it("maps help, risk, and neutral to coloured bullets", () => {
    expect(legReasonTone("With Powell out → +3.5 pts")).toBe("help");
    expect(legReasonTone("Role risk: x")).toBe("risk");
    expect(legReasonTone("Hit this line in 7 of last 10")).toBe("neutral");
    expect(legReasonBulletClass("help")).toMatch(/price-green/);
    expect(legReasonBulletClass("risk")).toMatch(/red-400/);
    expect(legReasonBulletClass("neutral")).toMatch(/sky-400/);
    expect(legReasonLineUi("Hit this line in 7 of last 10").className).toMatch(/sky-300/);
  });
});

describe("leg sheet polish (source)", () => {
  it("uses legReasonLineUi bullets and omits % vs fair from why", () => {
    expect(legSheet).toContain("legReasonLineUi");
    expect(legSheet).toContain("legReasonBulletClass");
    expect(legSheet).toContain("isPriceFairReasonLine");
    expect(legSheet).toContain('data-testid="leg-sheet-drag-handle"');
    expect(legSheet).not.toMatch(
      /data-testid="leg-sheet-panel"[\s\S]*onTouchStart=/
    );
    expect(legSheet).toContain('data-testid="leg-sheet-below"');
    expect(legSheet).toContain("overflow-y-auto");
    expect(legSheet).toMatch(/rounded-lg bg-white\/10 object-cover/);
  });

  it("PlayerAvatar defaults to square object-cover", () => {
    expect(avatarSrc).toMatch(/rounded-lg.*object-cover/);
    expect(avatarSrc).not.toMatch(/rounded-full.*object-cover shrink-0/);
  });
});

describe("leg sheet polish (jsdom)", () => {
  /**
   * @vitest-environment jsdom
   */
  it("renders toned bullets without price vs fair copy in why", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      createElement(LegSheet, {
        leg: sampleLeg(),
        picks: [sampleLeg()],
        onClose: () => {},
      })
    );
    await act(async () => {});

    const why = document.body.querySelector("[data-testid='leg-sheet-why']");
    expect(why).not.toBeNull();
    const text = why?.textContent ?? "";
    expect(text).not.toMatch(/% vs fair/i);
    expect(why?.querySelectorAll("li").length).toBeGreaterThanOrEqual(1);
    expect(
      why?.querySelector(".bg-price-green, .bg-red-400, .bg-sky-400\\/70")
    ).not.toBeNull();

    root.unmount();
    host.remove();
    document.querySelectorAll("[data-testid='leg-sheet']").forEach((n) => n.remove());
  });
});