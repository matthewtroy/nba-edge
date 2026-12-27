import { describe, expect, it, vi } from "vitest";
import {
  clearDataJsonCache,
  dataJsonInflightSizeForTests,
  fetchDataJsonCached,
} from "../src/lib/data-json-cache";
import {
  clearSlateBundleCacheForTests,
  readSlateBundleCache,
  writeSlateBundleCache,
} from "../src/lib/slate-bundle-cache";
import {
  loadViewerPicks,
  shouldFetchLegacyPicksJson,
} from "../src/lib/picks-json-load";
import { viewerSlateVersion } from "../src/lib/viewer-slate-version";
import type { DataIndexFile } from "@lib/data-index";
import { dataJsonUsesNoStore } from "../src/lib/fetch-data-json";

describe("viewer data speed", () => {
  it("skips legacy picks.json when picks-index exists", () => {
    expect(shouldFetchLegacyPicksJson([])).toBe(false);
    expect(shouldFetchLegacyPicksJson([{ id: "x" } as never])).toBe(false);
    expect(shouldFetchLegacyPicksJson(null)).toBe(true);
  });

  it("loadViewerPicks does not request picks.json when index exists", async () => {
    const requested: string[] = [];
    const picks = await loadViewerPicks(async (file) => {
      requested.push(file);
      if (file.endsWith("picks-index.json")) return [{ id: "a" }];
      throw new Error(`unexpected ${file}`);
    }, "2026-12-01/");
    expect(picks.picksIndexRows).not.toBeNull();
    expect(requested.some((f) => f.endsWith("picks.json"))).toBe(false);
  });

  it("dedupes in-flight JSON fetches per file version", async () => {
    clearDataJsonCache();
    let calls = 0;
    const fetchJson = vi.fn(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 5));
      return { ok: true };
    });
    const a = fetchDataJsonCached(fetchJson, "slate.json", "v1");
    const b = fetchDataJsonCached(fetchJson, "slate.json", "v1");
    expect(dataJsonInflightSizeForTests()).toBe(1);
    await Promise.all([a, b]);
    expect(calls).toBe(1);
  });

  it("uses index lastUpdated for slate version before meta", () => {
    const index = {
      dates: [{ date: "2026-12-01", lastUpdated: "from-index" }],
    } as DataIndexFile;
    expect(viewerSlateVersion(index, "2026-12-01", "from-meta")).toBe("from-index");
  });

  it("bundle cache hit avoids refetch on unchanged version", () => {
    clearSlateBundleCacheForTests();
    writeSlateBundleCache("2026-12-01", "v1", false, "full", {
      slate: [],
      injuries: [],
      picks: [],
      multis: [],
      multisNotBuilt: [],
      officialCard: null,
      meta: { lastUpdated: "v1", sources: {}, slateSize: 0 },
      history: { legs: [], multis: [], calibration: [] },
      injuryStatusHistory: null,
      results: null,
      clvStore: null,
      sweepMeta: null,
      scoutMeta: null,
      gameLogCache: null,
    });
    expect(readSlateBundleCache("2026-12-01", "v1", false, "full")).not.toBeNull();
    expect(readSlateBundleCache("2026-12-01", "v2", false, "full")).toBeNull();
  });

  it("versioned slate JSON uses browser cache; index is no-store", () => {
    expect(dataJsonUsesNoStore("index.json")).toBe(true);
    expect(dataJsonUsesNoStore("2026-12-01/meta.json")).toBe(false);
  });
});