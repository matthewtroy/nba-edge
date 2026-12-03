import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { buildAngleFirstContext } from "./angle-first-official.js";
import { angleFamiliesForDiscoveryLeg } from "./angle-discovery-families.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { REQUESTED_BASE_FAMILIES } from "./angle-discovery-requested.js";

/** One synthetic slate exercising every requested base family label (offline test only). */
export function familiesEmittedOnFixtureSlate(): Set<string> {
  const slate: SlateGame[] = [
    {
      id: "g1",
      homeTeam: "Home",
      awayTeam: "Away",
      homeTeamId: "h1",
      awayTeamId: "a1",
      startTime: "2026-11-05T23:00:00Z",
      startTimeSydney: "2026-11-06T10:00:00+11:00",
      consensusTotal: 228,
      consensusSpread: -3.5,
      homeB2B: false,
      awayB2B: false,
      status: "scheduled",
    },
  ];
  const slateGameIds = new Set(["g1"]);
  const injuries: InjuryEntry[] = [
    {
      playerId: "inj1",
      playerName: "Out Star",
      teamId: "a1",
      teamName: "Away",
      gameId: "g1",
      status: "Out",
      source: "fixture",
      updatedAt: "2026-11-05T09:00:00Z",
    },
  ];
  const pitLogs = new Map<string, PlayerGameLog[]>([
    [
      "p1",
      [
        {
          gameId: "b2b",
          date: "2026-11-04",
          minutes: 28,
          pts: 14,
          reb: 6,
          ast: 2,
          threes: 1,
        },
        {
          gameId: "old",
          date: "2026-11-03",
          minutes: 32,
          pts: 22,
          reb: 8,
          ast: 4,
          threes: 2,
        },
        {
          gameId: "older",
          date: "2026-11-01",
          minutes: 30,
          pts: 18,
          reb: 7,
          ast: 3,
          threes: 1,
        },
      ],
    ],
  ]);

  const legs: { leg: PickLeg; plays?: PlaybookPlayId[]; price: number; engine: boolean }[] = [
    {
      engine: true,
      price: 1.85,
      plays: ["R1", "R2", "R3", "R4"],
      leg: {
        id: "p1-pts-20",
        gameId: "g1",
        team: "Home",
        opponent: "Away",
        playerId: "p1",
        playerName: "Ben",
        headshotUrl: "",
        market: "pts",
        line: 20,
        probability: 0.55,
        fairPrice: 1.9,
        takeAt: 2,
        bestPrice: 1.85,
        bestBookie: "Sportsbet",
        bookiePrices: { Sportsbet: 1.85, TAB: 1.72, Ladbrokes: 1.8 },
        oddsPulledAt: "2026-11-05T10:00:00Z",
        tags: ["playbook:R1"],
        reasons: [{ type: "form", text: "12/20 at this line; tracking FGA volume" }],
      },
    },
    {
      engine: false,
      price: 2.55,
      plays: ["R1", "R2", "R3", "R4"],
      leg: {
        id: "p1-pts-24",
        gameId: "g1",
        team: "Home",
        opponent: "Away",
        playerId: "p1",
        playerName: "Ben",
        headshotUrl: "",
        market: "pts",
        line: 24,
        probability: 0.48,
        fairPrice: 2.1,
        takeAt: 2.2,
        bestPrice: 2.55,
        bestBookie: "Sportsbet",
        bookiePrices: { Sportsbet: 2.55, PointsBet: 2.1, TAB: 2.15 },
        oddsPulledAt: "2026-11-05T10:00:00Z",
        tags: ["playbook:R4", "Value", "Bookie disagreement", "Pecking order block"],
        reasons: [{ type: "pace", text: "Pace-up matchup rank 28th allowing" }],
      },
    },
    {
      engine: false,
      price: 4.2,
      plays: ["R7"],
      leg: {
        id: "p2-reb-8",
        gameId: "g1",
        team: "Home",
        opponent: "Away",
        playerId: "p2",
        playerName: "Big",
        headshotUrl: "",
        market: "reb",
        line: 8,
        probability: 0.42,
        fairPrice: 2.5,
        takeAt: 2.6,
        bestPrice: 4.2,
        bestBookie: "TAB",
        bookiePrices: { TAB: 4.2, Betr: 3.8 },
        oddsPulledAt: "2026-11-05T10:00:00Z",
        tags: ["playbook:R7"],
        reasons: [],
        returningMostlyWithout: true,
      },
    },
    {
      engine: false,
      price: 6.5,
      plays: ["R6"],
      leg: {
        id: "p3-ast-5",
        gameId: "g1",
        team: "Home",
        opponent: "Away",
        playerId: "p3",
        playerName: "Guard",
        headshotUrl: "",
        market: "ast",
        line: 5,
        probability: 0.35,
        fairPrice: 3,
        takeAt: 3.1,
        bestPrice: 6.5,
        bestBookie: "Dabble",
        bookiePrices: { Dabble: 6.5, Sportsbet: 5.9 },
        oddsPulledAt: "2026-11-05T10:00:00Z",
        tags: ["playbook:R6"],
        reasons: [],
      },
    },
    {
      engine: false,
      price: 3.1,
      plays: ["R2"],
      leg: {
        id: "p4-pts-12",
        gameId: "g1",
        team: "Away",
        opponent: "Home",
        playerId: "p4",
        playerName: "Visitor",
        headshotUrl: "",
        market: "pts",
        line: 12,
        probability: 0.4,
        fairPrice: 2.5,
        takeAt: 2.6,
        bestPrice: 3.1,
        bestBookie: "Sportsbet",
        bookiePrices: { Sportsbet: 3.1, Ladbrokes: 2.9 },
        oddsPulledAt: "2026-11-05T10:00:00Z",
        tags: [],
        reasons: [],
      },
    },
  ];

  pitLogs.set("p4", [
    {
      gameId: "rest",
      date: "2026-11-01",
      minutes: 26,
      pts: 10,
      reb: 4,
      ast: 6,
      threes: 0,
    },
    {
      gameId: "rest2",
      date: "2026-10-28",
      minutes: 24,
      pts: 8,
      reb: 3,
      ast: 5,
      threes: 0,
    },
  ]);

  const emitted = new Set<string>();
  for (const row of legs) {
    const ctx = buildAngleFirstContext({
      picks: [row.leg],
      injuries,
      logsByPlayer: pitLogs,
    });
    const families = angleFamiliesForDiscoveryLeg({
      leg: row.leg,
      picks: legs.map((x) => x.leg),
      ctx,
      engineTagged: row.engine,
      impliedFromPrice: 1 / row.price,
      settledPrice: row.price,
      situationPlays: row.plays,
      slate,
      slateDate: "2026-11-05",
      slateGameIds,
      logsByPlayer: pitLogs,
      injuries,
    });
    for (const f of families) {
      if ((REQUESTED_BASE_FAMILIES as readonly string[]).includes(f)) emitted.add(f);
    }
  }
  return emitted;
}