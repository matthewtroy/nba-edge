import { describe, expect, it } from "vitest";
import { sweepWatchdogAlert } from "../lib/sweep-watchdog";
import type { SlateGame } from "../lib/types";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-12-01T02:00:00.000Z",
  startTimeSydney: "1:00 pm",
  homeTeam: "Boston Celtics",
  awayTeam: "New York Knicks",
  homeTeamId: "2",
  awayTeamId: "18",
  consensusTotal: 220,
  consensusSpread: -4,
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

describe("sweep watchdog", () => {
  it("fresh heartbeat within 45m — no banner", () => {
    const now = new Date("2026-12-01T01:30:00.000Z");
    const alert = sweepWatchdogAlert("2026-12-01T01:00:00.000Z", [game], now);
    expect(alert.stale).toBe(false);
  });

  it("stale heartbeat with tip inside 12h — admin banner", () => {
    const now = new Date("2026-12-01T01:30:00.000Z");
    const alert = sweepWatchdogAlert("2026-12-01T00:00:00.000Z", [game], now);
    expect(alert.stale).toBe(true);
    expect(alert.message).toMatch(/heartbeat older than 45/i);
    expect(alert.message).toMatch(/Knicks/);
  });

  it("stale heartbeat but no tip within 12h — silent", () => {
    const farGame: SlateGame = {
      ...game,
      startTime: "2026-12-02T02:00:00.000Z",
    };
    const now = new Date("2026-12-01T01:30:00.000Z");
    const alert = sweepWatchdogAlert("2026-12-01T00:00:00.000Z", [farGame], now);
    expect(alert.stale).toBe(false);
  });
});