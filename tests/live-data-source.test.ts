import { describe, expect, it, vi } from "vitest";
import {
  LIVE_DATA_CACHE_TTL_MS,
  dataBranchRawUrl,
  fetchDataBranchJson,
  liveDataVersion,
  slateLiveRelativePaths,
} from "../lib/live-data-source";

describe("live data branch fetch", () => {
  it("builds raw github urls with minute bucket cache bust", () => {
    const t = 120_000;
    expect(liveDataVersion(t)).toBe(String(Math.floor(t / LIVE_DATA_CACHE_TTL_MS)));
    const url = dataBranchRawUrl("2026-12-08/injuries.json", liveDataVersion(t));
    expect(url).toContain("raw.githubusercontent.com/matthewtroy/nba-edge/data/public/data/");
    expect(url).toContain("2026-12-08/injuries.json");
    expect(url).toContain(`v=${liveDataVersion(t)}`);
  });

  it("resolves slate-relative paths", () => {
    expect(slateLiveRelativePaths("2026-12-08").injuries).toBe("2026-12-08/injuries.json");
    expect(slateLiveRelativePaths("2026-12-08").newsEvents).toBe(
      "2026-12-08/news-events.json"
    );
  });

  it("fetches JSON from data branch url", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ defaultDate: "2026-12-08" }),
    }));
    const data = await fetchDataBranchJson<{ defaultDate: string }>(
      "index.json",
      fetchMock as unknown as typeof fetch
    );
    expect(data.defaultDate).toBe("2026-12-08");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("index.json"),
      expect.objectContaining({ cache: "no-store" })
    );
  });
});