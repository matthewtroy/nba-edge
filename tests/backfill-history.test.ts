import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import {
  resolveBackfillRange,
  yesterdaySydneyYmd,
  parseBackfillYmd,
} from "../lib/backfill-history-range";
import {
  BACKFILL_HISTORICAL_MARKETS,
  HISTORICAL_ODDS_MARKETS,
  historicalEventOddsUrl,
  historicalEventsIsoBeforeEarliestTip,
  historicalEventsUrl,
  historicalSlateEventsIso,
  HISTORICAL_SNAPSHOT_MINUTES_BEFORE_TIP,
  shouldStopOnLowCredits,
  ODDS_API_STOP_REMAINING,
  parseBackfillRegions,
} from "../lib/historical-odds-request";
import {
  BACKFILL_MIN_REMAINING_AFTER,
  DEFAULT_BACKFILL_MAX_CREDITS,
  estimateBackfillCredits,
  evaluateBackfillCreditGuard,
  parseBackfillMaxCredits,
} from "../lib/backfill-credit-guard";
import { classifyHistoricalResponse } from "../lib/historical-odds-access";
import {
  oddsMapToSerializable,
  oddsMapFromSerializable,
  historyOddsExists,
  writeHistoryOddsMap,
} from "../lib/history-odds-map";
import {
  appendHistoricalOddsArchivePayload,
  historicalArchiveExists,
} from "../lib/odds-archive";
import { publishCutoffForSlate, injuriesAtPublishCutoff } from "../lib/historical-injury-backfill";
import {
  runHistoryBackfill,
  shouldStopBackfillOnEmptyMajority,
  snapshotIsoBeforeTip,
} from "../lib/backfill-history-run";
import { commenceTimeMatchesSlate, matchOddsEventIdForGame } from "../lib/odds-team-match";
import { historicalAccessDenied } from "../lib/historical-access-denied";
import type { SlateGame } from "../lib/types";
import { EXPERIMENTAL_CARD, experimentalCardEnabled, setExperimentalCardRuntimeOverride } from "../lib/experimental-card-config";

describe("backfill history range", () => {
  it("parses YYYY-MM-DD and iterates inclusive", () => {
    expect(parseBackfillYmd("2026-11-01")).not.toBeNull();
    const r = resolveBackfillRange({ from: "2026-11-01", to: "2026-11-03" });
    expect("dates" in r && r.dates).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
  });

  it("defaults to through yesterday Sydney", () => {
    const now = new Date("2026-12-01T14:00:00.000Z");
    const y = yesterdaySydneyYmd(now);
    const r = resolveBackfillRange({ from: y, now });
    expect("to" in r && r.to).toBe(y);
  });
});

describe("historical odds request", () => {
  it("builds URLs with au decimal markets", () => {
    const iso = "2026-11-01T02:00:00.000Z";
    const events = historicalEventsUrl("key", historicalSlateEventsIso("2026-11-01"));
    expect(events).toContain("historical/sports/basketball_nba/events");
    expect(events).toContain(encodeURIComponent("2026-11-01T18:00:00Z"));
    const odds = historicalEventOddsUrl("key", "ev1", iso);
    expect(odds).toContain("regions=au");
    expect(odds).toContain("oddsFormat=decimal");
    for (const m of HISTORICAL_ODDS_MARKETS) {
      expect(odds).toContain(m);
    }
    expect(odds).not.toContain("player_double_double");
    expect(odds).not.toContain("player_triple_double");
  });

  it("backfill uses exactly four alternate markets", () => {
    expect(BACKFILL_HISTORICAL_MARKETS).toEqual([
      "player_points_alternate",
      "player_rebounds_alternate",
      "player_assists_alternate",
      "player_threes_alternate",
    ]);
    expect(HISTORICAL_ODDS_MARKETS.length).toBe(4);
  });

  it("stops on low credits", () => {
    expect(shouldStopOnLowCredits(ODDS_API_STOP_REMAINING - 1)).toBe(true);
    expect(shouldStopOnLowCredits(ODDS_API_STOP_REMAINING)).toBe(false);
  });

  it("parses last-cost header via fetchHistoricalJson", async () => {
    const { fetchHistoricalJson, parseOddsCreditsLast } = await import(
      "../lib/historical-odds-request"
    );
    const headers = new Headers({
      "x-requests-remaining": "5000",
      "x-requests-last": "60",
    });
    expect(parseOddsCreditsLast(headers)).toBe(60);
    const res = await fetchHistoricalJson("https://example.test/odds", async () =>
      new Response(JSON.stringify({ data: [] }), { status: 200, headers })
    );
    expect(res.lastCost).toBe(60);
    expect(res.remaining).toBe(5000);
  });
});

describe("history odds map + archive", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hist-odds-"));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("writes serializable odds map and skips when present", () => {
    const map = new Map<string, Record<string, number>>();
    map.set("a|pts|10", { SportsBet: 1.9 });
    writeHistoryOddsMap(tmp, "2026-11-01", map);
    expect(historyOddsExists(tmp, "2026-11-01")).toBe(true);
    const round = oddsMapFromSerializable(
      oddsMapToSerializable(map)
    );
    expect(round.get("a|pts|10")?.SportsBet).toBe(1.9);
  });

  it("archives historical gzip per event", () => {
    appendHistoricalOddsArchivePayload(tmp, "2026-11-01", "evt-9", { x: 1 });
    expect(historicalArchiveExists(tmp, "2026-11-01", "evt-9")).toBe(true);
  });
});

describe("injuries at publish cutoff", () => {
  it("uses Sydney publish cutoff and mocked PDF", async () => {
    const cutoff = publishCutoffForSlate("2026-11-30");
    expect(cutoff).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const games: SlateGame[] = [
      {
        id: "g1",
        startTime: "2026-11-30T23:00:00.000Z",
        startTimeSydney: "",
        homeTeam: "H",
        awayTeam: "A",
        homeTeamId: "10",
        awayTeamId: "11",
        homeB2B: false,
        awayB2B: false,
        status: "Scheduled",
      },
    ];
    const rows = await injuriesAtPublishCutoff("2026-11-30", games, async () => ({
      ok: true as const,
      result: {
        text: "Cunningham,CadeProbableInjury Duren,JalenOutInjury Robinson,DuncanOutInjury",
        url: "https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-29_09_50PM.pdf",
        tryLog: [],
        playersParsed: 2,
      },
    }));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({ source: "NBA Official" });
  });
});

describe("backfill run with mocks", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "backfill-run-"));
    setExperimentalCardRuntimeOverride(null);
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("idempotent skip when odds.json exists", async () => {
    writeHistoryOddsMap(tmp, "2026-11-05", new Map());
    const fetchJson = vi.fn();
    const report = await runHistoryBackfill({
      dataRoot: tmp,
      apiKey: "k",
      from: "2026-11-05",
      to: "2026-11-05",
      deps: {
        fetchScoreboard: async () => ({ events: [] }),
        fetchJson,
      },
    });
    expect(report.days[0]?.skipped).toBe(true);
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it("defaults backfill regions to au only", () => {
    expect(parseBackfillRegions("")).toEqual(["au"]);
  });

  it("includes us when explicitly requested", () => {
    expect(parseBackfillRegions("us")).toEqual(["us"]);
    expect(parseBackfillRegions("au,us")).toEqual(["au", "us"]);
  });

  it("does not call empty snapshots denial", () => {
    expect(classifyHistoricalResponse(200, { data: { bookmakers: [] } }, 0)).toBe("empty");
  });

  it("stops slate when more than half of matched events return empty odds", () => {
    expect(shouldStopBackfillOnEmptyMajority(3, 5)).toBe(true);
    expect(shouldStopBackfillOnEmptyMajority(2, 5)).toBe(false);
    expect(shouldStopBackfillOnEmptyMajority(10, 0)).toBe(false);
  });

  it("events list snapshot is ~2h before earliest Sydney slate tip", () => {
    const games: SlateGame[] = [
      {
        id: "g1",
        startTime: "2026-11-12T01:00:00.000Z",
        startTimeSydney: "",
        homeTeam: "Knicks",
        awayTeam: "Celtics",
        homeTeamId: "18",
        awayTeamId: "2",
        homeB2B: false,
        awayB2B: false,
        status: "Scheduled",
      },
      {
        id: "g2",
        startTime: "2026-11-12T03:30:00.000Z",
        startTimeSydney: "",
        homeTeam: "Lakers",
        awayTeam: "Bucks",
        homeTeamId: "13",
        awayTeamId: "15",
        homeB2B: false,
        awayB2B: false,
        status: "Scheduled",
      },
    ];
    const iso = historicalEventsIsoBeforeEarliestTip(games, "2026-11-12");
    expect(iso).toBe(snapshotIsoBeforeTip("2026-11-12T01:00:00.000Z"));
    expect(iso).not.toBe(historicalSlateEventsIso("2026-11-12"));
    expect(HISTORICAL_SNAPSHOT_MINUTES_BEFORE_TIP).toBe(120);
  });

  it("matches teams and commence within ±12h", () => {
    const game: SlateGame = {
      id: "g1",
      startTime: "2026-11-12T01:00:00.000Z",
      startTimeSydney: "",
      homeTeam: "New York Knicks",
      awayTeam: "Boston Celtics",
      homeTeamId: "18",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "Scheduled",
    };
    expect(commenceTimeMatchesSlate(game.startTime, "2026-11-12T00:30:00.000Z")).toBe(true);
    expect(commenceTimeMatchesSlate(game.startTime, "2026-11-13T12:00:00.000Z")).toBe(false);
    const id = matchOddsEventIdForGame(game, [
      {
        id: "ev1",
        home_team: "New York Knicks",
        away_team: "Boston Celtics",
        commence_time: "2026-11-12T00:30:00.000Z",
      },
    ]);
    expect(id).toBe("ev1");
  });

  it("dry-run fetches events only and logs planned requests", async () => {
    const game: SlateGame = {
      id: "g1",
      startTime: "2026-11-06T23:00:00.000Z",
      startTimeSydney: "",
      homeTeam: "Lakers",
      awayTeam: "Celtics",
      homeTeamId: "13",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "Scheduled",
    };
    const fetchJson = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: {
        data: [
          {
            id: "oev",
            home_team: "Los Angeles Lakers",
            away_team: "Boston Celtics",
            commence_time: game.startTime,
          },
        ],
      },
      remaining: 9000,
      lastCost: 1,
    });
    const report = await runHistoryBackfill({
      dataRoot: tmp,
      apiKey: "k",
      from: "2026-11-07",
      to: "2026-11-07",
      dryRun: true,
      deps: {
        fetchScoreboard: async () => ({
          events: [
            {
              id: "e1",
              date: game.startTime,
              competitions: [
                {
                  id: "c1",
                  date: game.startTime,
                  competitors: [
                    {
                      id: "13",
                      homeAway: "home",
                      team: { id: "13", displayName: "Los Angeles Lakers" },
                    },
                    {
                      id: "2",
                      homeAway: "away",
                      team: { id: "2", displayName: "Boston Celtics" },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        fetchJson,
      },
    });
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(report.days[0]?.dryRun).toBe(true);
    expect(report.days[0]?.plannedOddsRequests).toBe(1);
    expect(historyOddsExists(tmp, "2026-11-07")).toBe(false);
  });

  it("stops when credits low", async () => {
    // Tip in Sydney on 2026-11-07 (AEDT = UTC+11): 10:00 Sydney = 23:00Z previous day.
    const game: SlateGame = {
      id: "g1",
      startTime: "2026-11-06T23:00:00.000Z",
      startTimeSydney: "",
      homeTeam: "Lakers",
      awayTeam: "Celtics",
      homeTeamId: "13",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "Scheduled",
    };
    const fetchJson = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: {
          data: [
            {
              id: "oev",
              home_team: "Los Angeles Lakers",
              away_team: "Boston Celtics",
              commence_time: game.startTime,
            },
          ],
        },
        remaining: 5000,
        lastCost: 1,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: { data: { bookmakers: [{ markets: [{ outcomes: [{ price: 2 }] }] }] } },
        remaining: ODDS_API_STOP_REMAINING - 5,
        lastCost: 1,
      });
    const report = await runHistoryBackfill({
      dataRoot: tmp,
      apiKey: "k",
      from: "2026-11-07",
      to: "2026-11-07",
      deps: {
        fetchScoreboard: async () => ({
          events: [
            {
              id: "e1",
              date: game.startTime,
              competitions: [
                {
                  id: "c1",
                  date: game.startTime,
                  competitors: [
                    {
                      id: "13",
                      homeAway: "home",
                      team: { id: "13", displayName: "Los Angeles Lakers" },
                    },
                    {
                      id: "2",
                      homeAway: "away",
                      team: { id: "2", displayName: "Boston Celtics" },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        fetchJson,
        fetchInjuryPdf: async () => [],
      },
    });
    expect(report.days[0]?.stoppedLowCredits).toBe(true);
  });
});

describe("historical access denied in backfill", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "backfill-denied-"));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("stops with deniedHistoricalAccess on 403 events", async () => {
    const game: SlateGame = {
      id: "g1",
      startTime: "2026-11-06T23:00:00.000Z",
      startTimeSydney: "",
      homeTeam: "Lakers",
      awayTeam: "Celtics",
      homeTeamId: "13",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "Scheduled",
    };
    const fetchJson = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: { message: "Historical endpoint not available on usage plan" },
      attempted: true,
      lastCost: 0,
    });
    expect(
      historicalAccessDenied({ status: 403, json: { message: "historical usage plan" } })
    ).toBe(true);
    const report = await runHistoryBackfill({
      dataRoot: tmp,
      apiKey: "k",
      from: "2026-11-07",
      to: "2026-11-07",
      deps: {
        fetchScoreboard: async () => ({
          events: [
            {
              id: "e1",
              date: game.startTime,
              competitions: [
                {
                  id: "c1",
                  date: game.startTime,
                  competitors: [
                    {
                      id: "13",
                      homeAway: "home",
                      team: { id: "13", displayName: "Los Angeles Lakers" },
                    },
                    {
                      id: "2",
                      homeAway: "away",
                      team: { id: "2", displayName: "Boston Celtics" },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        fetchJson,
        fetchInjuryPdf: async () => [],
      },
    });
    expect(report.deniedHistoricalAccess).toBe(true);
    expect(report.days[0]?.requestAttempts).toBeGreaterThanOrEqual(1);
  });
});

describe("backfill credit guard", () => {
  it("estimates games × markets × regions × 10", () => {
    expect(estimateBackfillCredits(8, ["au"])).toBe(8 * 4 * 1 * 10);
    expect(estimateBackfillCredits(5, ["au", "us"])).toBe(5 * 4 * 2 * 10);
  });

  it("aborts when estimate exceeds cap", () => {
    const v = evaluateBackfillCreditGuard({
      estimate: DEFAULT_BACKFILL_MAX_CREDITS + 1,
      maxCredits: DEFAULT_BACKFILL_MAX_CREDITS,
    });
    expect(v.abort).toBe(true);
  });

  it("aborts when remaining would dip below floor", () => {
    const estimate = 2000;
    const v = evaluateBackfillCreditGuard({
      estimate,
      maxCredits: DEFAULT_BACKFILL_MAX_CREDITS,
      creditsRemaining: estimate + BACKFILL_MIN_REMAINING_AFTER - 1,
    });
    expect(v.abort).toBe(true);
  });

  it("parses max credits from env default", () => {
    expect(parseBackfillMaxCredits()).toBe(DEFAULT_BACKFILL_MAX_CREDITS);
    expect(parseBackfillMaxCredits("12000")).toBe(12000);
  });
});

describe("experimental card default", () => {
  it("compile-time false", () => {
    setExperimentalCardRuntimeOverride(null);
    expect(EXPERIMENTAL_CARD).toBe(false);
    expect(experimentalCardEnabled()).toBe(false);
  });
});