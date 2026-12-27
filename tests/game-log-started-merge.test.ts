import { describe, expect, it } from "vitest";
import { mergePlayerGameLogsPreferEspn } from "../lib/baseline";
import {
  NOT_STARTING_TAG,
  PROJECTED_STARTER_TAG,
  applyConfirmedBenchLegTags,
  projectTeamStarters,
  teamLatestPlayedGameDate,
} from "../lib/projected-starters";
import type { PickLeg, PlayerGameLog } from "../lib/types";

describe("game-log started field", () => {
  it("mergePlayerGameLogsPreferEspn keeps boxscore started on espn row", () => {
    const espn: PlayerGameLog = {
      gameId: "g1",
      date: "2026-12-20",
      minutes: 32,
      pts: 10,
      reb: 4,
      ast: 2,
      threes: 1,
      source: "espn",
    };
    const box: PlayerGameLog = {
      ...espn,
      started: true,
      source: "boxscore",
    };
    const out = mergePlayerGameLogsPreferEspn([espn, box])[0]!;
    expect(out.source).toBe("espn");
    expect(out.started).toBe(true);
  });
});

describe("projectTeamStarters staleness", () => {
  it("returns unknown when newest starter game is older than latest team game", () => {
    const players = [
      {
        id: "a",
        logs: [
          { gameId: "old", date: "2026-12-25", minutes: 30, started: true },
          { gameId: "new", date: "2026-12-27", minutes: 28, started: false },
        ],
      },
      {
        id: "b",
        logs: [
          { gameId: "old", date: "2026-12-25", minutes: 31, started: true },
          { gameId: "new", date: "2026-12-27", minutes: 29, started: false },
        ],
      },
      {
        id: "c",
        logs: [
          { gameId: "old", date: "2026-12-25", minutes: 32, started: true },
          { gameId: "new", date: "2026-12-27", minutes: 27, started: false },
        ],
      },
      {
        id: "d",
        logs: [
          { gameId: "old", date: "2026-12-25", minutes: 33, started: true },
          { gameId: "new", date: "2026-12-27", minutes: 26, started: false },
        ],
      },
      {
        id: "e",
        logs: [
          { gameId: "old", date: "2026-12-25", minutes: 34, started: true },
          { gameId: "new", date: "2026-12-27", minutes: 25, started: false },
        ],
      },
    ];
    expect(teamLatestPlayedGameDate(players)).toBe("2026-12-27");
    const proj = projectTeamStarters({
      teamId: "1",
      players,
      injuries: [],
    });
    expect(proj.source).toBe("unknown");
    expect(proj.playerIds).toEqual([]);
  });
});

describe("confirmed bench leg tags", () => {
  it("marks projected starter legs not in confirmed five", () => {
    const leg = {
      id: "x",
      playerId: "p1",
      playerName: "A",
      team: "BOS",
      gameId: "g",
      tags: [PROJECTED_STARTER_TAG],
    } as PickLeg;
    const confirmed = new Map([["10", new Set(["p2"])]]);
    const teamMap = new Map([["p1", "10"]]);
    applyConfirmedBenchLegTags([leg], confirmed, teamMap);
    expect(leg.tags).toContain(NOT_STARTING_TAG);
    expect(leg.tags).not.toContain(PROJECTED_STARTER_TAG);
  });
});