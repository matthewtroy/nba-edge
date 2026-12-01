import { describe, expect, it } from "vitest";
import { minutesRampEvidence } from "../lib/returning-minutes-ramp";
import type { PlayerGameLog } from "../lib/types";

describe("R6 returning minutes ramp", () => {
  it("formats minutes ramp in reason line", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "1", date: "2026-11-28", minutes: 31, pts: 12, reb: 8, ast: 10, threes: 1, fga: 10, fta: 2 },
      { gameId: "2", date: "2026-11-26", minutes: 24, pts: 10, reb: 6, ast: 8, threes: 1, fga: 8, fta: 2 },
      { gameId: "3", date: "2026-11-24", minutes: 18, pts: 8, reb: 5, ast: 6, threes: 1, fga: 6, fta: 1 },
    ];
    const ramp = minutesRampEvidence(logs);
    expect(ramp?.reasonLine).toMatch(/18 → 24 → 31/);
  });
});