import { describe, expect, it } from "vitest";
import {
  isScoutWindowOpen,
  isScoutWindowSydney,
  observeLiveFinals,
  scoutSlateOpenedLog,
  scoutWindowOpenAt,
  scoutWindowOpenAtSydney,
} from "../lib/scout-window";
import type { SlateGame } from "../lib/types";

const baseGame = (id: string, startTime: string, status: string): SlateGame => ({
  id,
  startTime,
  startTimeSydney: "—",
  homeTeam: "H",
  awayTeam: "A",
  homeTeamId: "1",
  awayTeamId: "2",
  homeB2B: false,
  awayB2B: false,
  status,
  consensusTotal: 220,
  consensusSpread: 0,
});

describe("scout window", () => {
  it("does not open before the prior slate last game is final", () => {
    const prior = [
      baseGame("g1", "2026-12-02T06:00:00.000Z", "final"),
      baseGame("g2", "2026-12-02T10:30:00.000Z", "in_progress"),
    ];
    const openAt = scoutWindowOpenAt(prior);
    const beforeFallback = new Date("2026-12-02T11:00:00.000Z");
    expect(isScoutWindowOpen(beforeFallback, prior)).toBe(false);
    expect(openAt.getTime()).toBeGreaterThan(beforeFallback.getTime());
  });

  it("opens after last final on the prior slate until official publish Sydney", () => {
    const prior = [
      {
        ...baseGame("g1", "2026-12-02T06:00:00.000Z", "final"),
        finalAt: "2026-12-02T06:15:00.000Z",
      },
      {
        ...baseGame("g2", "2026-12-02T06:00:00.000Z", "final"),
        finalAt: "2026-12-02T06:30:00.000Z",
      },
    ];
    const openAt = scoutWindowOpenAt(prior);
    const afterFinal = new Date("2026-12-02T07:00:00.000Z");
    expect(isScoutWindowOpen(afterFinal, prior)).toBe(true);
    expect(isScoutWindowSydney(afterFinal, openAt)).toBe(true);
    const afterPublish = new Date("2026-12-02T08:05:00.000Z");
    expect(isScoutWindowOpen(afterPublish, prior)).toBe(false);
  });

  it("opens on the tick after last game final, not last tip+3h", () => {
    const prior = [
      {
        ...baseGame("g1", "2026-12-02T06:00:00.000Z", "final"),
        finalAt: "2026-12-02T05:30:00.000Z",
      },
    ];
    const beforeFinal = new Date("2026-12-02T05:29:00.000Z");
    const tickAfter = new Date("2026-12-02T05:31:00.000Z");
    expect(isScoutWindowOpen(beforeFinal, prior)).toBe(false);
    expect(isScoutWindowOpen(tickAfter, prior)).toBe(true);
    expect(scoutSlateOpenedLog(prior, tickAfter)).toBe(
      "scout: slate opened — last game final at 2026-12-02T05:30:00.000Z"
    );
    const noStatus = [baseGame("g1", "2026-12-02T06:00:00.000Z", "")];
    expect(isScoutWindowOpen(tickAfter, noStatus)).toBe(false);
  });

  it("stays closed after tip+3h when a game still has a non-final status", () => {
    const prior = [baseGame("g1", "2026-12-02T06:00:00.000Z", "live")];
    const afterFallback = new Date("2026-12-02T10:00:00.000Z");
    expect(isScoutWindowOpen(afterFallback, prior)).toBe(false);
  });

  it("opens at last tip+3h when finals unknown", () => {
    const prior = [baseGame("g1", "2026-12-02T03:00:00.000Z", "")];
    const openAt = scoutWindowOpenAt(prior);
    expect(openAt.toISOString()).toBe(new Date("2026-12-02T06:00:00.000Z").toISOString());
    expect(isScoutWindowOpen(new Date("2026-12-02T05:59:00.000Z"), prior)).toBe(false);
    expect(isScoutWindowOpen(new Date("2026-12-02T06:01:00.000Z"), prior)).toBe(true);
  });

  it("opens on the tick a live board marks the last game final", () => {
    const prior = [baseGame("g1", "2026-12-05T02:30:00.000Z", "live")];
    const seen = new Date("2026-12-05T04:45:00.000Z");
    const stamped = observeLiveFinals(
      prior,
      [{ id: "g1", homeTeamId: "1", awayTeamId: "2", status: "final" }],
      seen
    );
    expect(isScoutWindowOpen(new Date("2026-12-05T04:44:00.000Z"), stamped)).toBe(false);
    expect(isScoutWindowOpen(seen, stamped)).toBe(true);
    expect(scoutWindowOpenAt(stamped).toISOString()).toBe(seen.toISOString());
  });

  it("legacy scoutWindowOpenAtSydney alias accepts prior slate", () => {
    const prior = [baseGame("g1", "2026-11-30T06:00:00.000Z", "final")];
    const openAt = scoutWindowOpenAtSydney(new Date(), prior);
    expect(openAt.getTime()).toBeLessThan(Number.MAX_SAFE_INTEGER);
  });
});