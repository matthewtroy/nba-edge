import { describe, expect, it } from "vitest";
import {
  absenceFreshnessFromMissedCount,
  consecutiveTeamGamesMissed,
  freshnessTag,
} from "../lib/playbook/new-absence";
import type { PlayerGameLog } from "../lib/types";

describe("absence freshness", () => {
  it("NEW for 1–2 missed team games", () => {
    expect(absenceFreshnessFromMissedCount(1)).toBe("NEW");
    expect(absenceFreshnessFromMissedCount(2)).toBe("NEW");
    expect(absenceFreshnessFromMissedCount(3)).toBe("ESTABLISHED");
  });

  it("counts consecutive missed from team schedule", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "a", date: "2026-12-01", minutes: 0, pts: 0, reb: 0, ast: 0 },
      { gameId: "b", date: "2026-11-30", minutes: 0, pts: 0, reb: 0, ast: 0 },
      { gameId: "c", date: "2026-11-29", minutes: 32, pts: 10, reb: 5, ast: 3 },
    ];
    const teamGames = [
      { gameId: "a", date: "2026-12-01" },
      { gameId: "b", date: "2026-11-30" },
      { gameId: "c", date: "2026-11-29" },
    ];
    expect(consecutiveTeamGamesMissed(logs, teamGames)).toBe(2);
    expect(freshnessTag("NEW")).toBe("absence-freshness:NEW");
  });
});