import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { runSpotChecks } from "../lib/spot-check-run";
import type { MissedAnglesFile } from "../lib/missed-angles";

const slate: SlateGame[] = [
  {
    id: "g1",
    homeTeam: "Pelicans",
    awayTeam: "Lakers",
    homeTeamId: "nop",
    awayTeamId: "lal",
    startTime: "2026-11-30T23:00:00.000Z",
    status: "scheduled",
  },
];

describe("spot-check-run", () => {
  it("passes nurkic when not in feed", () => {
    const picks: PickLeg[] = [
      {
        id: "p1",
        gameId: "g1",
        team: "Pelicans",
        opponent: "Lakers",
        playerId: "q",
        playerName: "Derik Queen",
        market: "reb",
        line: 8,
        probability: 0.55,
        fairPrice: 1.9,
        takeAt: 1.01,
        tags: [],
      },
    ];
    const cache: GameLogCacheFile = {};
  const injuries: InjuryEntry[] = [];
    const r = runSpotChecks({
      slateDate: "2026-11-30",
      picks,
      slate,
      injuries,
      cache,
    });
    const missed: MissedAnglesFile = {
      entries: [
        {
          slateDate: "2026-11-30",
          playerId: "3102530",
          playerName: "Jusuf Nurkic",
          gameId: "g1",
          angles: ["return-ramp", "hub-passer"],
          note: "19-game absence",
        },
      ],
    };
    const r2 = runSpotChecks({
      slateDate: "2026-11-30",
      picks,
      slate,
      injuries,
      cache,
      missedAngles: missed,
    });
    expect(r2.checks.nurkic_not_in_feed.pass).toBe(true);
    expect(r.checks).toHaveProperty("queen_reb_zion");
    expect(Object.keys(r.checks)).toHaveLength(8);
  });
});