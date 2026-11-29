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
  tierLegMetalMeetsBodyContrast,
  TIER_METAL_POLISH_LAYER,
  TIER_METAL_BAND_DARKEST,
  TIER_LEG_LINE_RGBA,
  TIER_LEG_BODY_TEXT,
  TIER_SHINE_CYCLE_S,
  TIER_SHINE_TRAVEL_S,
  tierLegShineTravelKeyframeEndPct,
  tierCardShellClass,
  tierLegRowAttrs,
  tierLegPlayerNameClass,
  tierLegShineDelayMs,
  tierLegShineDelayStyle,
} from "../lib/tier-materials";
import { normalizeLegTier } from "../lib/leg-tier";
import { legRowLiveTrackingClass } from "../lib/live-leg-ui";
import type { LiveLegView } from "../lib/live-leg";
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
    expect(TIER_NAME_STOPS.radiant[2]).toBe("#FFD8E4");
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

  it("metal plate surface meets body text contrast (no text scrim)", () => {
    for (const tier of ["silver", "diamond", "radiant"] as const) {
      expect(tierLegMetalMeetsBodyContrast(tier)).toBe(true);
    }
  });

  it("maps card, leg tint bleed, and shine delay hooks", () => {
    expect(tierCardShellClass("silver")).toContain("tier-card-shell--silver");
    expect(tierCardShellClass(null)).toBe("");
    expect(tierLegPlayerNameClass("diamond")).toContain("tier-leg-name--diamond");
    expect(tierLegPlayerNameClass("none")).toBe("");
    expect(tierLegRowAttrs("none").className).toBe("");
    expect(tierLegRowAttrs("silver")).toEqual({
      "data-leg-tier": "silver",
      className: "tier-leg-glow tier-leg-glow--silver tier-leg-glow-bleed",
    });
    expect(tierLegShineDelayMs("leg-a")).toBeGreaterThanOrEqual(0);
    expect(tierLegShineDelayMs("leg-a")).toBeLessThan(2000);
    expect(tierLegShineDelayStyle("leg-a")?.["--tier-shine-delay"]).toMatch(/^\d+ms$/);
  });

  it("index.css leg plates: bleed on pseudo only, two-layer polish metal, card-border lines", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).not.toMatch(/\.tier-leg-tile/);
    expect(css).not.toMatch(/\.tier-leg-wash/);
    expect(css).not.toMatch(/tier-leg-avatar-ring/);
    expect(css).not.toMatch(/tier-leg-metal-vignette/);
    expect(css).not.toMatch(/feather-mask/);
    expect(css).not.toMatch(/tier-leg-text-col::before/);
    expect(css).not.toMatch(/tier-leg-specular-a/);
    expect(css).not.toMatch(/tier-leg-plate-bevel/);
    expect(css).not.toMatch(/tier-leg-plate-outer/);
    expect(css).not.toMatch(/--tier-leg-fade-top/);
    expect(css).not.toMatch(/mask-image/);
    expect(css).not.toMatch(/feTurbulence/);
    expect(css).not.toMatch(/tier-leg-brush-noise/);
    expect(css).not.toMatch(/data:image\/svg/);
    expect(css).not.toMatch(/\.tier-leg-glow-bleed\s*\{[\s\S]*margin-inline/);
    expect(css).toMatch(/\.tier-leg-glow-bleed::before[\s\S]*left:\s*-1rem/);
    expect(css).toMatch(/\.tier-leg-glow--silver/);
    expect(css).toMatch(/\.tier-leg-glow--diamond/);
    expect(css).toMatch(/\.tier-leg-glow--radiant/);
    expect(css).toMatch(/linear-gradient\(\s*105deg/);
    expect(css).toMatch(/#2a2f36 0%/);
    expect(css).toMatch(/#12294a 0%/);
    expect(css).toMatch(/#2c1a16 0%/);
    expect(css).toMatch(/--tier-leg-metal-polish/);
    expect(css).toMatch(/--tier-leg-metal-layers:[\s\S]*--tier-leg-metal-polish/);
    expect(css).toMatch(/\.tier-leg-glow::before[\s\S]*background-repeat:\s*no-repeat/);
    expect(css).toMatch(/\.tier-leg-glow::before[\s\S]*inset:\s*0/);
    expect(css).toMatch(/rgba\(185,\s*193,\s*204,\s*0\.55\)/);
    expect(css).toMatch(/rgba\(63,\s*180,\s*255,\s*0\.5\)/);
    expect(css).toMatch(/rgba\(245,\s*215,\s*142,\s*0\.5\)/);
    expect(css).toMatch(/leg-rows-stack\s*>\s*\.tier-leg-glow\s*\{[\s\S]*border-top:\s*1px/);
    expect(css).toMatch(
      /\[data-leg-tier="silver"\]\s*\+\s*\[data-leg-tier="silver"\][\s\S]*border-top-width:\s*0/
    );
    expect(css).toMatch(/\.tier-leg-glow \+ :not\(\.tier-leg-glow\)/);
    expect(css).toMatch(/\.tier-leg-glow\.leg-row-live-won::before/);
    expect(css).toMatch(/\.tier-leg-glow\.leg-row-live-lost::before/);
    expect(css).toMatch(/animation-name:\s*var\(--tier-shine-animation\)/);
    expect(css).toMatch(/animation-duration:\s*var\(--tier-shine-duration\)/);
    expect(TIER_LEG_LINE_RGBA.silver).toBe("rgba(185, 193, 204, 0.55)");
    expect(TIER_METAL_POLISH_LAYER).toMatch(/180deg/);
    for (const tier of ["silver", "diamond", "radiant"] as const) {
      expect(contrastRatio(TIER_LEG_BODY_TEXT, TIER_METAL_BAND_DARKEST[tier])).toBeGreaterThanOrEqual(
        4.5
      );
    }
  });

  it("shine cycles 12/10/8s with ~4.5s travel, 110deg band ~40% width", () => {
    expect(TIER_SHINE_CYCLE_S).toEqual({ silver: 12, diamond: 10, radiant: 8 });
    expect(TIER_SHINE_TRAVEL_S).toBe(4.5);
    expect(tierLegShineTravelKeyframeEndPct("silver")).toBe(37.5);
    expect(tierLegShineTravelKeyframeEndPct("diamond")).toBe(45);
    expect(tierLegShineTravelKeyframeEndPct("radiant")).toBeCloseTo(56.25, 2);
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/--tier-shine-duration:\s*12s/);
    expect(css).toMatch(/--tier-shine-duration:\s*10s/);
    expect(css).toMatch(/--tier-shine-duration:\s*8s/);
    expect(css).toMatch(/tier-leg-shine-sweep-12s/);
    expect(css).toMatch(/tier-leg-shine-sweep-10s/);
    expect(css).toMatch(/tier-leg-shine-sweep-8s/);
    expect(css).toMatch(/110deg/);
    expect(css).toMatch(/transparent 30%/);
    expect(css).toMatch(/transparent 70%/);
    expect(css).toMatch(/rgba\(255,\s*255,\s*255,\s*0\.14\)/);
    expect(css).toMatch(/rgba\(207,\s*235,\s*255,\s*0\.16\)/);
    expect(css).toMatch(/rgba\(255,\s*231,\s*194,\s*0\.24\)/);
    expect(css).toMatch(/#2c1a16 0%/);
    expect(css).toMatch(/inset 0 0 20px rgba\(255,\s*196,\s*120,\s*0\.35\)/);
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

  it("pick leg row applies tier tint bleed when legTier set", async () => {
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
    expect(host.querySelector(".tier-leg-avatar-ring")).toBeFalsy();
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

  it("live won tier row keeps plate class, live fill replaces metal, keeps name gradient", async () => {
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
    expect(row.className).toContain("tier-leg-glow");
    expect(row.className).toContain("leg-row-live-won");
    expect(row.querySelector(".tier-leg-name--silver")).toBeTruthy();
    expect(row.querySelector(".tier-leg-avatar-ring")).toBeFalsy();
    expect(legRowLiveTrackingClass({ state: "won", line: 10, actual: 12, market: "pts" })).toBe(
      "leg-row-live-won"
    );
    root.unmount();
    host.remove();
  });
});

describe("tier CSS reduced motion", () => {
  it("index.css disables shine, radiant shimmer, stars, conic border under reduced-motion and share", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/tier-card-shell--radiant::before[\s\S]*animation: none/);
    expect(css).toMatch(/conic-gradient/);
    expect(css).toMatch(/tier-radiant-border-spin/);
    expect(css).toMatch(/\.tier-leg-glow::before[\s\S]*animation: none/);
    expect(css).toMatch(/\.tier-leg-glow::after[\s\S]*animation: none/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-glow::after[\s\S]*animation: none/);
    expect(css).toMatch(/tier-leg-radiant-metal-shimmer/);
    expect(css).toMatch(/tier-leg-radiant-stars-twinkle/);
    expect(css).toMatch(/--tier-leg-radiant-stars:\s*none/);
  });
});

describe("tier row layout parity", () => {
  function renderPickRow(leg: PickLeg, liveView?: LiveLegView) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    return {
      host,
      done: async () => {
        root.unmount();
        host.remove();
      },
      render: () =>
        new Promise<void>((resolve) => {
          root.render(
            createElement(PickLegRow, {
              leg,
              injuries: [],
              myBookie: "Ladbrokes",
              onTap: () => {},
              liveView,
            })
          );
          requestAnimationFrame(() => resolve());
        }),
    };
  }

  const baseLeg = (overrides: Partial<PickLeg>): PickLeg => ({
    id: "parity-leg",
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "1",
    playerName: "Parity Player",
    market: "pts",
    line: 10,
    probability: 0.6,
    fairPrice: 1.4,
    takeAt: 1.5,
    tags: [],
    reasons: [],
    starterEligible: true,
    ...overrides,
  });

  it("tiered row matches untiered avatar, text, and price column offsets", async () => {
    const untiered = renderPickRow(baseLeg({ id: "u", legTier: "none" }));
    const tiered = renderPickRow(baseLeg({ id: "t", legTier: "diamond" }));
    await untiered.render();
    await tiered.render();

    const uRow = untiered.host.querySelector("[data-testid='pick-leg-row']") as HTMLElement;
    const tRow = tiered.host.querySelector("[data-testid='pick-leg-row']") as HTMLElement;
    const uAvatar = uRow.querySelector("img, [class*='rounded-full']") as HTMLElement;
    const tAvatar = tRow.querySelector("img, [class*='rounded-full']") as HTMLElement;
    const uText = uRow.querySelector(".tier-leg-text-col") as HTMLElement;
    const tText = tRow.querySelector(".tier-leg-text-col") as HTMLElement;
    const uPriceCol = uRow.children[2] as HTMLElement;
    const tPriceCol = tRow.children[2] as HTMLElement;
    expect(uAvatar?.className).toBe(tAvatar?.className);
    expect(uRow.className).toMatch(/grid-cols-\[32px_1fr_76px\]/);
    expect(tRow.className).toMatch(/grid-cols-\[32px_1fr_76px\]/);
    expect(tRow.className).not.toMatch(/margin-inline/);
    expect(getComputedStyle(uRow).paddingLeft).toBe(getComputedStyle(tRow).paddingLeft);
    expect(uAvatar.getBoundingClientRect().left).toBeCloseTo(tAvatar.getBoundingClientRect().left, 0);
    expect(uText.getBoundingClientRect().left).toBeCloseTo(tText.getBoundingClientRect().left, 0);
    expect(uPriceCol.getBoundingClientRect().left).toBeCloseTo(tPriceCol.getBoundingClientRect().left, 0);

    await untiered.done();
    await tiered.done();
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
    expect(host.querySelectorAll("[data-testid='leg-row']").length).toBe(9);
    expect(host.querySelector("[data-card-tier='radiant']")).toBeTruthy();
    expect(host.querySelector(".leg-row-live-won")).toBeTruthy();
    expect(host.querySelector(".leg-row-live-lost")).toBeTruthy();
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