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
  TIER_RADIANT_DRIFT_S,
  TIER_RADIANT_TITLE_BG_SIZE_PX,
  TIER_RADIANT_GLOW_PULSE_S,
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
    expect(TIER_TITLE_LINE_STOPS.diamond[0]).toBe("#4FA8FF");
    expect(TIER_TITLE_LINE_STOPS.radiant[0]).toBe("#FFF8E1");
    expect(TIER_TITLE_LINE_STOPS.diamond).not.toContain("#FFFFFF");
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
    expect(css).toMatch(/#4fa8ff 0%/);
    expect(css).toMatch(/#fff8e1 0%/);
    const diamondTitleCss = css.slice(
      css.indexOf(".tier-leg-title-line--diamond {"),
      css.indexOf(".tier-leg-title-line--radiant {")
    );
    expect(diamondTitleCss).not.toMatch(/#ffffff/i);
    expect(diamondTitleCss).toMatch(/#4fa8ff/);
    expect(diamondTitleCss).toMatch(/drop-shadow\(0 0 4px rgba\(80,\s*165,\s*255/);
    const bronzeTitleCss = css.slice(
      css.indexOf(".tier-leg-title-line--bronze {"),
      css.indexOf(".tier-leg-title-line--diamond {")
    );
    const radiantTitleCss = css.slice(
      css.indexOf(".tier-leg-title-line--radiant {"),
      css.indexOf("@keyframes tier-title-glint-9s")
    );
    expect(radiantTitleCss).toMatch(/font-weight:\s*600/);
    expect(bronzeTitleCss).not.toMatch(/font-weight:\s*600/);
    expect(css).toMatch(/tier-title-glint-9s/);
    expect(css).toMatch(/tier-title-glint-7s/);
    expect(css).toMatch(/tier-title-glint-5s/);
    expect(css).toMatch(/tier-radiant-title-drift 4s/);
    expect(css).toMatch(/background-size:[\s\S]*140px 100%/);
    expect(css).toMatch(
      /\.tier-leg-title-line--radiant[\s\S]*drop-shadow\(0 0 3px rgba\(255,\s*255,\s*255,\s*0\.75\)\)[\s\S]*drop-shadow\(0 0 10px rgba\(255,\s*214,\s*110/
    );
    expect(css).toMatch(/\.tier-card-shell--bronze/);
    expect(css).not.toMatch(/conic-gradient/);
    expect(css).not.toMatch(/tier-radiant-border-spin/);
    expect(css).not.toMatch(/tier-card-shell--[a-z]+::before[\s\S]*transform:\s*rotate/);
    expect(css).toMatch(/tier-radiant-glow-pulse 4s ease-in-out/);
    expect(css).toMatch(/0 0 12px rgba\(255,\s*225,\s*150,\s*0\.35\)/);
    expect(css).toMatch(/0 0 26px rgba\(255,\s*210,\s*120,\s*0\.2\)/);
    for (const stop of titleLineGradientStops("radiant")) {
      expect(stop).not.toMatch(/ff6f/i);
      expect(stop).not.toMatch(/a98b/i);
    }
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--bronze[\s\S]*#f2c29a/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--diamond[\s\S]*#8fd0ff/);
    expect(css).toMatch(
      /\[data-tier-static\][\s\S]*\.tier-leg-title-line--radiant[\s\S]*background-clip:\s*text/
    );
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line--radiant[\s\S]*#ffe58f/);
    expect(TIER_TITLE_FALLBACK_COLOR.bronze).toBe("#F2C29A");
    expect(TIER_TITLE_FALLBACK_COLOR.diamond).toBe("#8FD0FF");
    expect(TIER_TITLE_FALLBACK_COLOR.radiant).toBe("#FFE58F");
    expect(TIER_RADIANT_DRIFT_S).toBe(4);
    expect(TIER_RADIANT_TITLE_BG_SIZE_PX).toBeLessThanOrEqual(160);
    expect(TIER_RADIANT_GLOW_PULSE_S).toBe(4);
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

    const section = host.querySelector("section");
    expect(section?.hasAttribute("data-tier-static")).toBe(true);
    const cardTier = section?.getAttribute("data-card-tier");
    if (cardTier) {
      expect(section?.className).toMatch(/tier-card-shell--/);
    } else {
      expect(section?.className ?? "").not.toMatch(/tier-card-shell--/);
    }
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
  it("index.css disables glint, radiant drift, glow pulse under reduced-motion and share", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(
      /prefers-reduced-motion: reduce[\s\S]*\.tier-card-shell--radiant[\s\S]*animation: none/
    );
    expect(css).not.toMatch(/conic-gradient/);
    expect(css).not.toMatch(/tier-radiant-border-spin/);
    expect(css).toMatch(/\[data-tier-static\][\s\S]*\.tier-leg-title-line[\s\S]*animation: none/);
    expect(css).toMatch(
      /\[data-tier-static\][\s\S]*\.tier-card-shell--radiant[\s\S]*animation: none/
    );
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
    const sheet = document.body.querySelector("[data-testid='tier-styles-sheet']");
    expect(sheet).toBeTruthy();
    expect(document.body.querySelectorAll("[data-testid='leg-row']").length).toBeGreaterThanOrEqual(7);
    expect(document.body.querySelector("[data-card-tier='radiant']")).toBeTruthy();
    expect(document.body.querySelector("[data-card-tier='bronze']")).toBeTruthy();
    expect(document.body.querySelector(".leg-row-live-won")).toBeTruthy();
    expect(document.body.querySelector(".leg-row-live-lost")).toBeTruthy();
    window.localStorage.removeItem(ADMIN_STORAGE_KEY);
    root.unmount();
    host.remove();
    sheet?.remove();
  });

  it("Results screen has no tier breakdown or tier styles entry", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/screens/ResultsScreen.tsx"), "utf8");
    expect(src).toMatch(/useAdminMode\(accountEmail\)/);
    expect(src).not.toMatch(/isAdminDevice/);
    expect(src).not.toMatch(/tier-styles-link/);
    expect(src).not.toMatch(/TierStylesSheet/);
    expect(src).not.toMatch(/data-results="by-tier"/);
  });
});