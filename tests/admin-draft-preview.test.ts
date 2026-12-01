/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import type { OfficialCardFile } from "../lib/official-card-time";
import type { DataBundle } from "../src/hooks/useData";
import { TodayScreen } from "../src/screens/TodayScreen";
import { GamesScreen } from "../src/screens/GamesScreen";
import { fixtureSlateDir, loadPublishedSlate } from "./public-data-fixture";
import { ADMIN_STORAGE_KEY } from "@lib/is-admin-device";
import { adminDraftPreviewActive } from "../lib/admin-draft-preview";
import { readAdminDeviceFlag } from "../lib/is-admin-device";
import { viewerUsesOfficialCard } from "../lib/slate-viewer-official";
import { shouldShowSlateBuildingScreen } from "../lib/slate-building-mode";

const liveTracking = { snapshot: null, legViews: new Map(), betViews: new Map() };

function draftTomorrowBundle(admin: boolean): DataBundle {
  const { slate, picks, meta, multisRaw } = loadPublishedSlate("2026-11-26");
  const index = JSON.parse(fs.readFileSync(path.join(fixtureSlateDir("2026-11-26"), "..", "data-index.json"), "utf8"));
  const multis = Array.isArray(multisRaw) ? multisRaw : multisRaw.bets ?? [];
  return {
    index: {
      ...index,
      todayDate: "2026-11-27",
      nextSlateDate: "2026-11-28",
      nextPublishAt: "2026-12-04T10:50:00.000Z",
      dates: [
        {
          date: "2026-11-28",
          status: "draft",
          statusLabel: "Draft",
          gameCount: slate.length,
          legCount: picks.length,
          multiCount: multis.length,
          lastUpdated: "2026-11-27T08:00:00.000Z",
          firstTipIso: "2026-11-28T09:00:00.000Z",
        },
      ],
    },
    selectedDate: "2026-11-28",
    slate,
    injuries: [],
    picks,
    multis,
    multisNotBuilt: [],
    officialCard: null,
    meta: { ...meta, slateTipDate: "2026-11-28" },
    history: { entries: [] },
    results: null,
    loading: false,
    previewSlate: true,
  } as unknown as DataBundle;
}

describe("isAdminDevice", () => {
  beforeEach(() => localStorage.clear());
  it("?admin=1 stores the flag on the device, ?admin=0 clears it", () => {
    expect(readAdminDeviceFlag("", localStorage)).toBe(false);
    expect(readAdminDeviceFlag("?admin=1", localStorage)).toBe(true);
    expect(readAdminDeviceFlag("", localStorage)).toBe(true);
    expect(readAdminDeviceFlag("?admin=0", localStorage)).toBe(false);
  });
});

describe("adminDraftPreviewActive", () => {
  it("activates for admin draft building only", () => {
    expect(
      adminDraftPreviewActive({ isAdmin: true, officialInUse: false, building: true })
    ).toBe(true);
    expect(
      adminDraftPreviewActive({ isAdmin: false, officialInUse: false, building: true })
    ).toBe(false);
    expect(
      adminDraftPreviewActive({ isAdmin: true, officialInUse: true, building: true })
    ).toBe(false);
  });
});

describe("Home draft preview", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    root.unmount();
    host.remove();
    localStorage.clear();
  });

  it("admin + draft building → preview banner and multi cards, no share", async () => {
    localStorage.setItem(ADMIN_STORAGE_KEY, "1");
    const data = draftTomorrowBundle(true);
    await act(async () => {
      root.render(
        createElement(TodayScreen, {
          data,
          slateDate: "2026-11-28",
          todayDate: "2026-11-27",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-27",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          showQ1: true,
          showLongshots: true,
          liveTracking,
        })
      );
    });
    expect(host.querySelector("[data-testid='draft-preview-banner']")).not.toBeNull();
    expect(host.querySelector("[data-testid='slate-building-screen']")).toBeNull();
    expect(host.querySelectorAll("[data-testid='multi-card-header']").length).toBeGreaterThan(0);
    expect(host.querySelector("[data-testid='multi-card-share-btn']")).toBeNull();
  });

  function assertNonAdminSlateHtml(host: ParentNode) {
    const text = host.textContent ?? "";
    expect(text).not.toMatch(/Odds API/i);
    expect(text).not.toMatch(/Scout \d+\//);
    expect(text).not.toMatch(/Preview, not published/i);
    expect(text).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(host.querySelector("[data-testid='draft-preview-banner']")).toBeNull();
    expect(host.querySelector("[data-testid='admin-ops-strip']")).toBeNull();
    expect(host.querySelector("[data-testid='scout-budget-banner']")).toBeNull();
  }

  it("logged-out non-admin + draft → building screen, no admin copy", async () => {
    const data = draftTomorrowBundle(false);
    expect(
      shouldShowSlateBuildingScreen({
        index: data.index,
        slateDate: "2026-11-28",
        todayDate: "2026-11-27",
        slateEmpty: false,
        officialCard: null,
        officialInUse: false,
        previewSlate: true,
      })
    ).toBe(true);
    await act(async () => {
      root.render(
        createElement(TodayScreen, {
          data,
          slateDate: "2026-11-28",
          todayDate: "2026-11-27",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-27",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          showQ1: true,
          showLongshots: true,
          liveTracking,
        })
      );
    });
    expect(host.querySelector("[data-testid='slate-building-screen']")).not.toBeNull();
    const publishLine = host.querySelector("[data-testid='slate-building-publish-line']")?.textContent ?? "";
    expect(publishLine).toMatch(/Tips publish(ing)?/);
    expect(publishLine).toMatch(/\(in \d+h \d+m\)|publishing now/i);
    assertNonAdminSlateHtml(host);
  });

  it("logged-in non-admin email + draft → still no admin copy", async () => {
    const data = {
      ...draftTomorrowBundle(false),
      scoutMeta: {
        version: 1 as const,
        creditsUsed: 80,
        creditsRemaining: 5920,
        apiCreditsRemaining: 13368,
      },
      oddsCacheCreditsRemaining: 13368,
    } as DataBundle;
    await act(async () => {
      root.render(
        createElement(TodayScreen, {
          data,
          slateDate: "2026-11-28",
          todayDate: "2026-11-27",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-27",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          showQ1: true,
          showLongshots: true,
          liveTracking,
          viewerEmail: "subscriber@example.com",
        })
      );
    });
    assertNonAdminSlateHtml(host);
  });

  it("admin + draft → preview banner and ops strip when scout meta present", async () => {
    localStorage.setItem(ADMIN_STORAGE_KEY, "1");
    const data = {
      ...draftTomorrowBundle(true),
      scoutMeta: {
        version: 1 as const,
        creditsUsed: 80,
        creditsRemaining: 5920,
        apiCreditsRemaining: 13368,
      },
      oddsCacheCreditsRemaining: 13368,
    } as DataBundle;
    await act(async () => {
      root.render(
        createElement(TodayScreen, {
          data,
          slateDate: "2026-11-28",
          todayDate: "2026-11-27",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-27",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          showQ1: true,
          showLongshots: true,
          liveTracking,
          viewerEmail: "subscriber@example.com",
        })
      );
    });
    expect(host.querySelector("[data-testid='draft-preview-banner']")).not.toBeNull();
    expect(host.querySelector("[data-testid='admin-ops-strip']")).not.toBeNull();
    expect(host.textContent).toMatch(/Scout 80\//);
    expect(host.textContent).toMatch(/Odds API 13368/);
    expect(host.textContent).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it("official slate → normal for admin and non-admin", async () => {
    const dir = fixtureSlateDir("2026-11-26");
    const { slate, picks, meta, multisRaw } = loadPublishedSlate("2026-11-26");
    const official = JSON.parse(
      fs.readFileSync(path.join(dir, "official-card.json"), "utf8")
    ) as OfficialCardFile;
    const index = JSON.parse(fs.readFileSync(path.join(dir, "..", "data-index.json"), "utf8"));
    const data = {
      index: { ...index, todayDate: "2026-11-26", nextSlateDate: "2026-11-28" },
      slate,
      picks,
      multis: Array.isArray(multisRaw) ? multisRaw : multisRaw.bets ?? [],
      officialCard: official,
      meta,
      injuries: [],
      multisNotBuilt: [],
      history: { entries: [] },
      results: null,
      loading: false,
    } as unknown as DataBundle;
    expect(
      viewerUsesOfficialCard({
        index: data.index,
        officialCard: official,
        slateDate: "2026-11-26",
        slateTipDate: meta.slateTipDate,
      })
    ).toBe(true);
    localStorage.setItem(ADMIN_STORAGE_KEY, "1");
    await act(async () => {
      root.render(
        createElement(TodayScreen, {
          data,
          slateDate: "2026-11-26",
          todayDate: "2026-11-26",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-26",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          showQ1: true,
          showLongshots: true,
          liveTracking,
        })
      );
    });
    expect(host.querySelector("[data-testid='draft-preview-banner']")).toBeNull();
    expect(host.querySelector("[data-testid='slate-building-screen']")).toBeNull();
    expect(host.querySelectorAll("[data-testid='multi-card-header']").length).toBeGreaterThan(0);
    expect(host.querySelector("[data-testid='multi-card-share-btn']")).not.toBeNull();
  });
});

describe("SGMs draft preview", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    root.unmount();
    host.remove();
    localStorage.clear();
  });

  it("admin on tomorrow pre-odds shows SGMs not prices-pending", async () => {
    localStorage.setItem(ADMIN_STORAGE_KEY, "1");
    const data = draftTomorrowBundle(true);
  const noFeedPicks = data.picks.map((p) => ({
      ...p,
      bookies: undefined,
      ladbrokes: undefined,
      sportsbet: undefined,
      tab: undefined,
      unibet: undefined,
      neds: undefined,
      bet365: undefined,
    }));
    const awaitingData = { ...data, picks: noFeedPicks } as DataBundle;
    await act(async () => {
      root.render(
        createElement(GamesScreen, {
          data: awaitingData,
          slateDate: "2026-11-28",
          todayDate: "2026-11-27",
          tomorrowDate: "2026-11-28",
          viewerTodayYmd: "2026-11-27",
          viewerTimeZone: "Australia/Sydney",
          onSlateDateChange: () => {},
          onLegTap: () => {},
          onCopy: () => {},
          onShareError: () => {},
          liveTracking,
        })
      );
    });
    expect(host.querySelector("[data-testid='draft-preview-banner']")).not.toBeNull();
    expect(host.querySelector("[data-testid='games-prices-pending']")).toBeNull();
  });
});