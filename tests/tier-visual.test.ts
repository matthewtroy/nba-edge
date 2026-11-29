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
  TIER_TITLE_LINE_STOPS,
  TIER_TITLE_FALLBACK_COLOR,
  contrastRatio,
  titleLineGradientStops,
  tierMeetsTitleLineContrast,
  TIER_GLINT_CYCLE_S,
  TIER_GLINT_TRAVEL_S,
  tierGlintTravelKeyframeEndPct,
  tierCardShellClass,
  tierLegRowAttrs,
  tierLegTitleLineClass,
  tierLegGlintDelayMs,
  tierLegGlintDelayStyle,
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
  for (const label of ["Radiant", "Diamond", "Bronze"] as const) {
    expect(text).not.toMatch(new RegExp(`\\b${label}\\b`));
  }
  expect(text).not.toMatch(/\bGold\b/);
  expect(text).not.toMatch(/\bSilver\b/);
  expect(text).not.toMatch(/tier based on fair/i);
  expect(text).not.toMatch(/fair-based tier/i);
}

describe("tier materials", () => {
  it("maps legacy frozen gold and silver → bronze on read", () => {
    expect(normalizeLegTier("gold")).toBe("bronze");
    expect(normalizeLegTier("silver")).toBe("bronze");
    expect(normalizeLegTier("diamond")).toBe("diamond");
  });

  it("exposes bronze, diamond, radiant title line stops", () => {
    expect(TIER_TITLE_LINE_STOPS.bronze[1]).toBe("#F2C29A");
    expect(TIER_TITLE_LINE_STOPS.diamond[1]).toBe("#E6F6FF");
    expect(TIER_TITLE_LINE_STOPS.radiant[2]).toBe("#B4E4FF");
  });

  it("title line gradient stops meet contrast on dark row", () => {
    for (const tier of ["bronze", "diamond", "radiant"] as const) {
      expect(tierMeetsTitleLineContrast(tier)).toBe(true);
      for (const stop of titleLineGradientStops(tier)) {
        expect(contrastRatio(stop, "#121821")).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("maps card shell, empty leg row class, and glint delay hooks", () => {
    expect(tierCardShellClass("bronze")).toContain("tier-card-shell--bronze");
    expect(tierCardShellClass(null)).toBe("");
    expect(tierLegTitleLineClass("diamond")).toContain("tier-leg-title-line--diamond");
    expect(tierLegTitleLineClass("none")).toBe("");
    expect(tierLegRowAttrs("none").className).toBe("");
    expect(tierLegRowAttrs("bronze")).toEqual({
      "data-leg-tier": "bronze",
      className: "",
    });
    expect(tierLegGlintDelayMs("leg-a")).toBeGreaterThanOrEqual(0);
    expect(tierLegGlintDelayMs("leg-a")).toBeLessThan(2000);
    expect(tierLegGlintDelayStyle("leg-a")?.["--tier-glint-delay"]).toMatch(/^\d+ms$/);
  });

  it("index.css: no leg plates; title-line gradient + glint; bronze card border", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).not.toMatch(/\.tier-leg-glow/);
    expect(css).not.toMatch(/tier-leg-metal/);
    expect(css).not.toMatch(/tier-leg-radiant-stars/);
    expect(css).toMatch(/\.tier-leg-title-line/);
    expect(css).toMatch(/box-decoration-break:\s*clone/);
    expect(css).toMatch(/\.tier-leg-title-line--bronze/);
    expect(css).toMatch(/\.tier-leg-title-line--diamond/);
    expect(css).toMatch(/\.tier-leg-title-line--radiant/);
    expect(css).toMatch(/100deg/);
    expect(css).toMatch(/#c98b5a 0%/);
    expect(css).toMatch(/#8ccbff 0%/);
    expect(css).toMatch(/#ffc4e1 0%/);
    expect(css).toMatch(/tier-title-glint-9s/);
    expect(css).toMatch(/tier-title-glint-7s/);
    expect(css).toMatch(/tier-title-glint-5s/);
    expect(css).toMatch(/tier-radiant-title-drift/);
    expect(css).toMatch(/\.tier-card-shell--bronze/);
    expect(css).toMatch(/#ffc4e1,\s*#d8c4ff,\s*#b4e4ff/);
    expect(css).toMatch(/0 0 20px rgba\(230,\s*220,\s*255,\s*0\.35\)/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--bronze[\s\S]*#f2c29a/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--diamond[\s\S]*#e6f6ff/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--radiant[\s\S]*#d8c4ff/);
    expect(TIER_TITLE_FALLBACK_COLOR.bronze).toBe("#F2C29A");
    expect(TIER_TITLE_FALLBACK_COLOR.diamond).toBe("#E6F6FF");
    expect(TIER_TITLE_FALLBACK_COLOR.radiant).toBe("#D8C4FF");
  });

  it("glint cycles 9/7/5s with ~1.8s travel", () => {
    expect(TIER_GLINT_CYCLE_S).toEqual({ bronze: 9, diamond: 7, radiant: 5 });
    expect(TIER_GLINT_TRAVEL_S).toBe(1.8);
    expect(tierGlintTravelKeyframeEndPct("bronze")).toBeCloseTo(20, 2);
    expect(tierGlintTravelKeyframeEndPct("diamond")).toBeCloseTo(25.714, 2);
    expect(tierGlintTravelKeyframeEndPct("radiant")).toBe(36);
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/animation:\s*tier-title-glint-9s/);
    expect(css).toMatch(/animation:\s*tier-title-glint-7s/);
    expect(css).toMatch(/tier-title-glint-5s/);
    expect(css).toMatch(/--tier-glint-delay/);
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

  it("pick leg row applies title-line gradient class when legTier set", async () => {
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
    expect(host.querySelector(".tier-leg-glow")).toBeFalsy();
    expect(host.querySelector(".tier-leg-title-line--diamond")).toBeTruthy();
    const titleSpan = host.querySelector(".tier-leg-title-line--diamond");
    expect(titleSpan?.textContent).toContain("Test Player");
    expect(titleSpan?.textContent).toMatch(/10|pts/i);
    hostTextExcludesTierWords(host.textContent ?? "");
    root.unmount();
    host.remove();
  });

  it("legacy gold and silver on frozen leg resolve as bronze visuals", async () => {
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
    expect(resolveLegTier(leg)).toBe("bronze");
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
    expect(host.querySelector("[data-leg-tier='bronze']")).toBeTruthy();
    expect(host.querySelector(".tier-leg-title-line--bronze")).toBeTruthy();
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
    expect(row?.className).not.toMatch(/tier-leg-title-line/);
    root.unmount();
    host.remove();
  });

  it("live won tier row has live tint only (no plates), keeps title gradient", async () => {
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
      legTier: "bronze",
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
    expect(row.querySelector(".tier-leg-title-line--bronze")).toBeTruthy();
    expect(legRowLiveTrackingClass({ state: "won", line: 10, actual: 12, market: "pts" })).toBe(
      "leg-row-live-won"
    );
    root.unmount();
    host.remove();
  });
});

describe("tier CSS reduced motion", () => {
  it("index.css disables glint, radiant drift, conic border under reduced-motion and share", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/tier-card-shell--radiant::before[\s\S]*animation: none/);
    expect(css).toMatch(/conic-gradient/);
    expect(css).toMatch(/tier-radiant-border-spin/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line[\s\S]*animation: none/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-card-shell--radiant::before[\s\S]*animation: none/);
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
    expect(tRow.className).not.toMatch(/tier-leg-glow/);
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
    expect(host.querySelectorAll("[data-testid='leg-row']").length).toBeGreaterThanOrEqual(7);
    expect(host.querySelector("[data-card-tier='radiant']")).toBeTruthy();
    expect(host.querySelector("[data-card-tier='bronze']")).toBeTruthy();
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