import { describe, expect, it } from "vitest";
import {
  GAME_LOG_CACHE_VERSION,
  cachePlayerMeta,
  type GameLogCacheFile,
} from "../lib/game-log-cache";

describe("game-log-cache meta", () => {
  it("stores playerName and position for unpriced roster players", () => {
    const cache: GameLogCacheFile = {
      "4600663": {
        fetchedAt: new Date().toISOString(),
        headshot: "",
        logs: [
          {
            gameId: "1",
            date: "2026-11-20",
            minutes: 22,
            pts: 8,
            reb: 5,
            ast: 1,
            threes: 0,
            source: "espn",
          },
        ],
        version: 4,
      },
      "5041935": {
        fetchedAt: new Date().toISOString(),
        headshot: "",
        logs: [
          {
            gameId: "2",
            date: "2026-11-21",
            minutes: 18,
            pts: 6,
            reb: 4,
            ast: 0,
            threes: 0,
            source: "espn",
          },
        ],
        version: 4,
      },
    };
    cachePlayerMeta(cache, "4600663", {
      playerName: "Zach Edey",
      position: "C",
      teamId: "29",
    });
    cachePlayerMeta(cache, "5041935", {
      playerName: "Ace Bailey",
      position: "PF",
      teamId: "29",
    });
    expect(cache["4600663"]?.playerName).toBe("Zach Edey");
    expect(cache["4600663"]?.position).toBe("C");
    expect(cache["5041935"]?.playerName).toBe("Ace Bailey");
    expect(cache["4600663"]?.version).toBe(GAME_LOG_CACHE_VERSION);
  });
});