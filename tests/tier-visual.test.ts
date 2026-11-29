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
import {
  TIER_MATERIALS,
  contrastRatio,
  legNameGradientStops,
  tierMeetsLegNameContrast,
  tierCardShellClass,
  tierLegPlayerNameClass,
} from "../lib/tier-materials";
import type { PickLeg } from "../lib/types";
import { loadPublishedSlate } from "./public-data-fixture";
import { picksByIdFromOfficialSnapshots } from "../lib/official-leg-snapshot";

function hostTextExcludesTierWords(text: string) {
  for (const label of ["Radiant", "Diamond"] as const) {
    expect(text).not.toMatch(new RegExp(`\\b${label}\\b`));
  }
  expect(text).not.toMatch(/\bGold\b/);
  expect(text).not.toMatch(/tier based on fair/i);
  expect(text).not.toMatch(/fair-based tier/i);
}

describe("tier materials", () => {
  it("exposes gold, diamond, radiant gradient stops", () => {
    expect(TIER_MATERIALS.gold.mid).toBe("#D4A24C");
    expect(TIER_MATERIALS.diamond.mid).toBe("#9FD3F5");
    expect(TIER_MATERIALS.radiant.extra).toBe("#F6D9A8");
  });

  it("leg name gradient stops meet contrast on dark row", () => {
    for (const tier of ["gold", "diamond", "radiant"] as const) {
      if (tier === "gold") {
        expect(contrastRatio("#ffffff", "#121821")).toBeGreaterThanOrEqual(4.5);
        continue;
      }
      expect(tierMeetsLegNameContrast(tier)).toBe(true);
      for (const stop of legNameGradientStops(tier)) {
        expect(contrastRatio(stop, "#121821")).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("maps card and leg class hooks", () => {
    expect(tierCardShellClass("gold")).toContain("tier-card-shell--gold");
    expect(tierCardShellClass(null)).toBe("");
    expect(tierLegPlayerNameClass("diamond")).toContain("tier-leg-name--diamond");
    expect(tierLegPlayerNameClass("none")).toBe("");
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

  it("pick leg row applies tier name class when legTier set", async () => {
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
    expect(host.querySelector(".tier-leg-name--diamond")).toBeTruthy();
    hostTextExcludesTierWords(host.textContent ?? "");
    root.unmount();
    host.remove();
  });
});

describe("tier CSS reduced motion", () => {
  it("index.css disables radiant shimmer under prefers-reduced-motion", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/tier-card-shell--radiant::before[\s\S]*animation: none/);
  });
});