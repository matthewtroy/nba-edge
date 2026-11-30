import { describe, expect, it } from "vitest";
import { NAME_TO_TRICODE } from "../lib/team-abbrev";
import {
  commenceTimeMatchesSlate,
  matchOddsEventIdForGame,
  oddsTeamMatchesSlate,
  resolveCanonicalTeamName,
} from "../lib/odds-team-match";
import {
  countPropsListedGames,
  matchedSlateGamesForProbe,
  PUBLISH_NOW_MAX_PROBE_GAMES,
} from "../lib/publish-now-probe";
import type { SlateGame } from "../lib/types";

const game = (
  id: string,
  home: string,
  away: string,
  startTime: string,
  commence?: string
): SlateGame & { _commence?: string } => ({
  id,
  startTime,
  startTimeSydney: "1:00 pm",
  homeTeam: home,
  awayTeam: away,
  homeTeamId: `${id}-h`,
  awayTeamId: `${id}-a`,
  homeB2B: false,
  awayB2B: false,
  status: "pre",
  _commence: commence,
});

describe("odds team match", () => {
  it("resolves all 30 NBA teams from full Odds API names", () => {
    for (const full of Object.keys(NAME_TO_TRICODE)) {
      const canonical = full === "Los Angeles Clippers" ? "LA Clippers" : full;
      expect(resolveCanonicalTeamName(full)).toBe(canonical);
    }
  });

  it("pairs nicknames: Trail Blazers, 76ers, Lakers", () => {
    expect(resolveCanonicalTeamName("Trail Blazers")).toBe("Portland Trail Blazers");
    expect(resolveCanonicalTeamName("76ers")).toBe("Philadelphia 76ers");
    expect(resolveCanonicalTeamName("Lakers")).toBe("Los Angeles Lakers");
    expect(resolveCanonicalTeamName("Los Angeles Clippers")).toBe("LA Clippers");
    expect(oddsTeamMatchesSlate("Celtics", "Boston Celtics")).toBe(true);
    expect(oddsTeamMatchesSlate("Knicks", "New York Knicks")).toBe(true);
    expect(oddsTeamMatchesSlate("LA Clippers", "Los Angeles Clippers")).toBe(true);
  });

  const DRY_RUN_UNMATCHED_PAIRS: [string, string][] = [
    ["LA Clippers", "Los Angeles Clippers"],
    ["Clippers", "Los Angeles Clippers"],
    ["LA Clippers", "LA Clippers"],
    ["Warriors", "Golden State Warriors"],
    ["Blazers", "Portland Trail Blazers"],
    ["76ers", "Philadelphia 76ers"],
  ];

  it("dry-run six previously unmatched Odds API labels now match ESPN slate", () => {
    for (const pair of DRY_RUN_UNMATCHED_PAIRS) {
      expect(oddsTeamMatchesSlate(pair[0], pair[1])).toBe(true);
    }
  });

  it("does not match on a single shared nickname (Raptors vs wrong opponent)", () => {
    const events = [
      {
        id: "ev-wrong",
        home_team: "Toronto Raptors",
        away_team: "Boston Celtics",
        commence_time: "2026-11-30T00:00:00.000Z",
      },
    ];
    const g = game(
      "g1",
      "Heat",
      "Celtics",
      "2026-11-30T00:00:00.000Z",
      "2026-11-30T00:00:00.000Z"
    );
    expect(matchOddsEventIdForGame(g, events)).toBeUndefined();
  });

  it("requires both teams and commence within ±12h", () => {
    const tip = "2026-11-30T12:00:00.000Z";
    const events = [
      {
        id: "ev1",
        home_team: "Miami Heat",
        away_team: "Boston Celtics",
        commence_time: tip,
      },
      {
        id: "ev-old",
        home_team: "Miami Heat",
        away_team: "Boston Celtics",
        commence_time: "2026-11-28T12:00:00.000Z",
      },
    ];
    const g = game("g1", "Heat", "Celtics", tip, tip);
    expect(matchOddsEventIdForGame(g, events)).toBe("ev1");
    expect(commenceTimeMatchesSlate(tip, "2026-11-28T12:00:00.000Z")).toBe(false);
    expect(commenceTimeMatchesSlate(tip, "2026-11-30T20:00:00.000Z")).toBe(true);
  });
});

describe("publish_now probe selection", () => {
  const events = [
    { id: "e1", home_team: "Boston Celtics", away_team: "New York Knicks", commence_time: "2026-11-30T01:00:00.000Z" },
    { id: "e2", home_team: "Los Angeles Lakers", away_team: "Phoenix Suns", commence_time: "2026-11-30T03:00:00.000Z" },
    { id: "e3", home_team: "Miami Heat", away_team: "Chicago Bulls", commence_time: "2026-11-30T05:00:00.000Z" },
  ];
  const slate = [
    game("g1", "Celtics", "Knicks", "2026-11-30T01:00:00.000Z"),
    game("g2", "Lakers", "Suns", "2026-11-30T03:00:00.000Z"),
    game("g3", "Heat", "Bulls", "2026-11-30T05:00:00.000Z"),
    game("g4", "Nuggets", "Jazz", "2026-11-30T07:00:00.000Z"),
  ];

  it("picks earliest three matched games", () => {
    const picked = matchedSlateGamesForProbe(slate, events);
    expect(picked.map((g) => g.id)).toEqual(["g1", "g2", "g3"]);
    expect(picked.length).toBeLessThanOrEqual(PUBLISH_NOW_MAX_PROBE_GAMES);
  });

  it("countPropsListedGames with both-team matcher", () => {
    expect(countPropsListedGames(slate, events, true)).toEqual({
      listed: 3,
      total: 4,
    });
    expect(countPropsListedGames(slate, events, false)).toEqual({
      listed: 0,
      total: 4,
    });
  });
});