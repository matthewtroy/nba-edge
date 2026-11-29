import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SlateGame } from "../lib/types";

const game = (id: string, home: string, away: string, start: string): SlateGame => ({
  id,
  startTime: start,
  startTimeSydney: "1:00 pm",
  homeTeam: home,
  awayTeam: away,
  homeTeamId: `${id}-h`,
  awayTeamId: `${id}-a`,
  homeB2B: false,
  awayB2B: false,
  status: "pre",
});

describe("runPublishNowProbe", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.restoreAllMocks());

  it("stops at first game with AU props within 3 probes", async () => {
    const events = [
      { id: "e1", home_team: "Boston Celtics", away_team: "New York Knicks", commence_time: "2026-11-30T01:00:00.000Z" },
      { id: "e2", home_team: "Los Angeles Lakers", away_team: "Phoenix Suns", commence_time: "2026-11-30T03:00:00.000Z" },
    ];
    vi.doMock("../scripts/fetch/odds-events.js", () => ({
      listOddsEvents: vi.fn().mockResolvedValue({ events, remaining: 99 }),
      fetchProbePlayerPoints: vi
        .fn()
        .mockResolvedValueOnce({ data: { bookmakers: [] }, remaining: 98 })
        .mockResolvedValueOnce({
          data: {
            bookmakers: [
              { markets: [{ key: "player_points", outcomes: [{ name: "Over" }] }] },
            ],
          },
          remaining: 97,
        }),
    }));
    const { runPublishNowProbe } = await import("../scripts/publish-now-probe.js");
    const slate = [
      game("g1", "Celtics", "Knicks", "2026-11-30T01:00:00.000Z"),
      game("g2", "Lakers", "Suns", "2026-11-30T03:00:00.000Z"),
    ];
    const result = await runPublishNowProbe("key", slate);
    expect(result.creditsUsed).toBe(2);
    expect(result.probedGames).toHaveLength(2);
    expect(result.probedGames[1]?.hasProps).toBe(true);
    expect(result.anyProbedHasProps).toBe(true);
  });
});