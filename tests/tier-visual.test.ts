/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { MultiCard } from "../src/components/MultiCard";
import { LegSheet } from "../src/components/LegSheet";
import { PickLegRow } from "../src/components/PickLegRow";
import { TierStylesSheet } from "../src/components/TierStylesSheet";
import {
  TIER_NAME_STOPS,
  contrastRatio,
  legNameGradientStops,
  tierMeetsLegNameContrast,
  tierLegGlowMeetsBodyContrast,
  tierCardShellClass,
  tierLegRowAttrs,
  tierLegPlayerNameClass,
  tierLegAvatarRingClass,
} from "../lib/tier-materials";
import { normalizeLegTier } from "../lib/leg-tier";
import { legRowLiveTrackingClass } from "../lib/live-leg-ui";
import type { PickLeg } from "../lib/types";
import { loadPublishedSlate } from "./public-data-fixture";
import { picksByIdFromOfficialSnapshots } from "../lib/official-leg-snapshot";
import { ADMIN_STORAGE_KEY } from "../lib/is-admin-device";
import { resolveLegTier } from "../src/components/TierStrip";

function hostTextExcludesTierWords(text: string) {
  for (const label of ["Radiant", "Diamond", "Silver"] as const) {
    expect(text).not.toMatch(new RegExp(`\\b${label}\\b`));
  }
  expect(text).not.toMatch(/\bGold\b/);
  expect(text).not.toMatch(/tier based on fair/i);
  expect(text).not.toMatch(/fair-based tier/i);
}

describe("tier materials", () => {
  it("maps legacy frozen gold → silver on read", () => {
    expect(normalizeLegTier("gold")).toBe("silver");
    expect(normalizeLegTier("diamond")).toBe("diamond");
  });

  it("exposes silver, diamond, radiant name stops", () => {
    expect(TIER_NAME_STOPS.silver[1]).toBe("#B9C1CC");
    expect(TIER_NAME_STOPS.diamond[1]).toBe("#4DB8FF");
    expect(TIER_NAME_STOPS.radiant[2]).toBe("#FFC9D4");
  });

  it("leg name gradient stops meet contrast on dark row", () => {
    for (const tier of ["silver", "diamond", "radiant"] as const) {
      expect(tierMeetsLegNameContrast(tier)).toBe(true);
      for (const stop of legNameGradientStops(tier)) {
        expect(contrastRatio(stop, "#121821")).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("leg glow backgrounds meet body text contrast", () => {
    for (const tier of ["silver", "diamond", "radiant"] as const) {
      expect(tierLegGlowMeetsBodyContrast(tier)).toBe(true);
    }
  });

  it("maps card, leg glow bleed, and avatar ring hooks", () => {
    expect(tierCardShellClass("silver")).toContain("tier-card-shell--silver");
    expect(tierCardShellClass(null)).toBe("");
    expect(tierLegPlayerNameClass("diamond")).toContain("tier-leg-name--diamond");
    expect(tierLegPlayerNameClass("none")).toBe("");
    expect(tierLegRowAttrs("none").className).toBe("");
    expect(tierLegRowAttrs("silver")).toEqual({
      "data-leg-tier": "silver",
      className: "tier-leg-glow tier-leg-glow--silver tier-leg-glow-bleed",
    });
    expect(tierLegAvatarRingClass("radiant")).toContain("tier-leg-avatar-ring--radiant");
    expect(tierLegAvatarRingClass("none")).toBe("");
  });

  it("index.css has leg glow (no wash/tile/sparkle)", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).not.toMatch(/\.tier-leg-tile/);
    expect(css).not.toMatch(/\.tier-leg-wash/);
    expect(css).not.toMatch(/tier-leg-sparkle/);
    expect(css).not.toMatch(/leg-rows-stack/);
    expect(css).toMatch(/\.tier-leg-glow--silver/);
    expect(css).toMatch(/\.tier-leg-glow--diamond/);
    expect(css).toMatch(/\.tier-leg-glow--radiant/);
    expect(css).toMatch(/\.tier-leg-glow-bleed/);
    expect(css).toMatch(/mask-image[\s\S]*10px/);
  });
});

describe("tier viewer UI", () => {
  it("share capture card has tier shell class, no tier words, static flag", async () => {
    const dir = path.join(process.cwd(), "tests/fixtures/2026-11-26");
    const { slate, picks } = loadPublishedSlate("2026-11-26");
    const official = JSON.parse(
      fs.readFileSync(path.join(dir, "official-card.json"), "utf8")
    );
    const multi = official.multis.find((m: { type: string }) => m.type === "mainPlay");
    const picksById = picksByIdFromOfficialSnapshots(official.legSnapshots, picks);

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(MultiCard, {
          multi,
          picksById,
          injuries: official.injuries,
          slate,
          shareCapture: true,
          officialDisplayOnly: true,
          lockedBookie: "Ladbrokes",
          liveCatalog: picks,
          publishedAt: official.publishedAt,
          onLegTap: () => {},
          onCopy: () => {},
        })
      );
      requestAnimationFrame(() => resolve());
    });

    const section = host.querySelector("[data-card-tier]");
    expect(section?.getAttribute("data-card-tier")).toBeTruthy();
    expect(section?.className).toMatch(/tier-card-shell--/);
    expect(section?.hasAttribute("data-tier-static")).toBe(true);
    hostTextExcludesTierWords(host.textContent ?? "");

    root.unmount();
    host.remove();
  });

  it("leg sheet has no tier label text", async () => {
    const { picks } = loadPublishedSlate("2026-11-26");
    const leg = picks[0] as PickLeg;
    if (!document.getElementById("leg-sheet-portal")) {
      const portal = document.createElement("div");
      portal.id = "leg-sheet-portal";
      document.body.appendChild(portal);
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(LegSheet, {
          leg,
          picks,
          onClose: () => {},
          myBookie: "Ladbrokes",
        })
      );
      requestAnimationFrame(() => resolve());
    });
    expect(host.querySelector("[data-testid='leg-sheet-tier']")).toBeNull();
    hostTextExcludesTierWords(host.textContent ?? "");
    root.unmount();
    host.remove();
  });

  it("pick leg row applies tier glow bleed and avatar ring when legTier set", async () => {
    const leg: PickLeg = {
      id: "t-leg",
      gameId: "g1",
      team: "A",
      opponent: "B",
      playerId: "1",
      playerName: "Test Player",
      market: "pts",
      line: 10,
      probability: 0.6,
      fairPrice: 1.4,
      takeAt: 1.5,
      legTier: "diamond",
      tags: [],
      reasons: [],
      starterEligible: true,
    };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(PickLegRow, {
          leg,
          injuries: [],
          myBookie: "Ladbrokes",
          onTap: () => {},
        })
      );
      requestAnimationFrame(() => resolve());
    });
    expect(host.querySelector("[data-leg-tier='diamond']")).toBeTruthy();
    expect(host.querySelector(".tier-leg-glow--diamond")).toBeTruthy();
    expect(host.querySelector(".tier-leg-glow-bleed")).toBeTruthy();
    expect(host.querySelector(".tier-leg-name--diamond")).toBeTruthy();
    expect(host.querySelector(".tier-leg-avatar-ring--diamond")).toBeTruthy();
    expect(host.querySelector(".tier-leg-glow--silver")).toBeFalsy();
    hostTextExcludesTierWords(host.textContent ?? "");
    root.unmount();
    host.remove();
  });

  it("legacy gold on frozen leg resolves as silver visuals", async () => {
    const leg: PickLeg = {
      id: "legacy-leg",
      gameId: "g1",
      team: "A",
      opponent: "B",
      playerId: "9",
      playerName: "Legacy Player",
      market: "pts",
      line: 10,
      probability: 0.6,
      fairPrice: 1.4,
      takeAt: 1.5,
      legTier: "gold",
      tags: [],
      reasons: [],
      starterEligible: true,
    };
    expect(resolveLegTier(leg)).toBe("silver");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(PickLegRow, {
          leg,
          injuries: [],
          myBookie: "Ladbrokes",
          onTap: () => {},
        })
      );
      requestAnimationFrame(() => resolve());
    });
    expect(host.querySelector("[data-leg-tier='silver']")).toBeTruthy();
    expect(host.querySelector(".tier-leg-glow--silver")).toBeTruthy();
    root.unmount();
    host.remove();
  });

  it("untiered pick leg row has no glow class or data-leg-tier", async () => {
    const leg: PickLeg = {
      id: "u-leg",
      gameId: "g1",
      team: "A",
      opponent: "B",
      playerId: "2",
      playerName: "Plain Player",
      market: "pts",
      line: 10,
      probability: 0.6,
      fairPrice: 1.4,
      takeAt: 1.5,
      legTier: "none",
      tags: [],
      reasons: [],
      starterEligible: true,
    };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(PickLegRow, {
          leg,
          injuries: [],
          myBookie: "Ladbrokes",
          onTap: () => {},
        })
      );
      requestAnimationFrame(() => resolve());
    });
    const row = host.querySelector("[data-testid='pick-leg-row']");
    expect(row?.getAttribute("data-leg-tier")).toBeNull();
    expect(row?.className).not.toMatch(/tier-leg-glow/);
    root.unmount();
    host.remove();
  });

  it("live won tier row drops glow, keeps ring and name gradient", async () => {
    const leg: PickLeg = {
      id: "w-leg",
      gameId: "g1",
      team: "A",
      opponent: "B",
      playerId: "3",
      playerName: "Winner",
      market: "pts",
      line: 10,
      probability: 0.6,
      fairPrice: 1.4,
      takeAt: 1.5,
      legTier: "silver",
      tags: [],
      reasons: [],
      starterEligible: true,
    };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(
        createElement(PickLegRow, {
          leg,
          injuries: [],
          myBookie: "Ladbrokes",
          onTap: () => {},
          liveView: {
            state: "won",
            line: 10,
            actual: 12,
            market: "pts",
          },
        })
      );
      requestAnimationFrame(() => resolve());
    });
    const row = host.querySelector("[data-testid='pick-leg-row']") as HTMLElement;
    expect(row.className).not.toMatch(/tier-leg-glow/);
    expect(row.className).toContain("leg-row-live-won");
    expect(row.querySelector(".tier-leg-name--silver")).toBeTruthy();
    expect(row.querySelector(".tier-leg-avatar-ring--silver")).toBeTruthy();
    expect(legRowLiveTrackingClass({ state: "won", line: 10, actual: 12, market: "pts" })).toBe(
      "leg-row-live-won"
    );
    root.unmount();
    host.remove();
  });
});

describe("tier CSS reduced motion", () => {
  it("index.css disables radiant shine drift under prefers-reduced-motion", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/tier-card-shell--radiant::before[\s\S]*animation: none/);
    expect(css).toMatch(/tier-leg-glow--radiant::after[\s\S]*animation: none/);
  });
});

describe("tier styles admin sheet", () => {
  it("renders sample legs when admin flag set", async () => {
    window.localStorage.setItem(ADMIN_STORAGE_KEY, "1");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await new Promise<void>((resolve) => {
      root.render(createElement(TierStylesSheet, { open: true, onClose: () => {} }));
      requestAnimationFrame(() => resolve());
    });
    const sheet = host.querySelector("[data-testid='tier-styles-sheet']");
    expect(sheet).toBeTruthy();
    expect(host.querySelectorAll("[data-testid='leg-row']").length).toBe(5);
    expect(host.querySelector("[data-card-tier='radiant']")).toBeTruthy();
    expect(host.querySelector(".leg-row-live-won")).toBeTruthy();
    window.localStorage.removeItem(ADMIN_STORAGE_KEY);
    root.unmount();
    host.remove();
  });

  it("Results screen exports tier styles link only for admin device", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/screens/ResultsScreen.tsx"), "utf8");
    expect(src).toMatch(/isAdminDevice\(\)/);
    expect(src).toMatch(/tier-styles-link/);
    expect(src).toMatch(/TierStylesSheet/);
  });
});