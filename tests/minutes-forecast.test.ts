import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import {
  buildTeamMinutesForecast,
  historicalAbsorptionWeights,
  normalizeTeamMinutesTo240,
  pPlayTonight,
  returnRampFactor,
  teamMinutesTotal,
} from "../lib/minutes-forecast";
import { isHubPasser } from "../lib/role-adjusted-projection";
import { minutesDeltaAngle, MINUTES_ANGLE_DELTA } from "../lib/minutes-forecast-angle";

function log(id: string, min: number, date: string): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes: min,
    pts: min * 0.4,
    reb: min * 0.2,
    ast: min * 0.15,
    threes: 0.3,
    source: "espn",
  };
}

describe("minutes forecast", () => {
  it("conserves 240 minutes per team", () => {
    const makeRotation = (prefix: string, min: number) =>
      Array.from({ length: 6 }, (_, i) =>
        log(`${prefix}${i}`, min + (i % 2), `2026-11-${String(20 + i).padStart(2, "0")}`)
      );
    const logs = new Map<string, PlayerGameLog[]>([
      ["a", makeRotation("a", 32)],
      ["b", makeRotation("b", 28)],
      ["c", makeRotation("c", 26)],
      ["d", makeRotation("d", 24)],
      ["e", makeRotation("e", 22)],
      ["f", makeRotation("f", 20)],
      ["g", makeRotation("g", 18)],
      ["h", makeRotation("h", 16)],
      ["i", makeRotation("i", 14)],
      ["star", makeRotation("s", 30)],
    ]);
    const injuries: InjuryEntry[] = [
      {
        playerId: "star",
        playerName: "Star",
        teamId: "t",
        teamName: "Team",
        gameId: "game1",
        status: "Out",
        source: "test",
        updatedAt: "2026-11-30T00:00:00Z",
      },
    ];
    const fc = buildTeamMinutesForecast({
      teamId: "t",
      gameId: "game1",
      players: [
        { id: "a", name: "A", position: "PG", gameLogs: logs.get("a")! },
        { id: "b", name: "B", position: "SG", gameLogs: logs.get("b")! },
        { id: "c", name: "C", position: "C", gameLogs: logs.get("c")! },
        { id: "d", name: "D", position: "PF", gameLogs: logs.get("d")! },
        { id: "e", name: "E", position: "C", gameLogs: logs.get("e")! },
        { id: "f", name: "F", position: "PF", gameLogs: logs.get("f")! },
        { id: "g", name: "G", position: "SG", gameLogs: logs.get("g")! },
        { id: "h", name: "H", position: "SF", gameLogs: logs.get("h")! },
        { id: "i", name: "I", position: "G", gameLogs: logs.get("i")! },
        { id: "star", name: "Star", position: "C", gameLogs: logs.get("star")! },
      ],
      injuries,
      gameLogsByPlayer: logs,
    });
    const total = teamMinutesTotal(fc);
    expect(total).toBeGreaterThan(235);
    expect(total).toBeLessThanOrEqual(240);
    const benef = fc.get("c");
    expect(benef && benef.delta).toBeGreaterThan(0);
  });

  it("weights questionable by pPlay", () => {
    const inj: InjuryEntry = {
      playerId: "q",
      playerName: "Q",
      teamId: "t",
      teamName: "T",
      gameId: "g",
      status: "Questionable",
      source: "t",
      updatedAt: "2026-11-30T00:00:00Z",
    };
    expect(pPlayTonight(inj, true)).toBeCloseTo(0.5, 1);
    expect(pPlayTonight({ ...inj, status: "Out" }, true)).toBe(0);
  });

  it("return ramp games 1–3", () => {
    expect(returnRampFactor(5, 1)).toBe(0.65);
    expect(returnRampFactor(5, 2)).toBe(0.8);
    expect(returnRampFactor(5, 3)).toBe(1);
    expect(returnRampFactor(2, 1)).toBe(1);
  });

  it("historical absorption prefers same-position lift", () => {
    const logs = new Map<string, PlayerGameLog[]>([
      [
        "absent",
        [
          log("w1", 30, "2026-11-01"),
          log("w2", 32, "2026-11-03"),
        ],
      ],
      [
        "ben",
        [
          { ...log("w1", 10, "2026-11-01"), gameId: "w1" },
          { ...log("wo1", 22, "2026-11-02"), gameId: "wo1" },
          { ...log("wo2", 24, "2026-11-04"), gameId: "wo2" },
        ],
      ],
    ]);
    const w = historicalAbsorptionWeights("absent", [{ playerId: "ben", logs: logs.get("ben")! }], logs);
    expect(w.get("ben")).toBeDefined();
  });

  it("minute delta creates angle both directions", () => {
    const up = minutesDeltaAngle({
      playerId: "1",
      playerName: "X",
      position: "C",
      baselineMinutes: 20,
      forecastMinutes: 20 + MINUTES_ANGLE_DELTA + 1,
      delta: MINUTES_ANGLE_DELTA + 1,
      reasonChain: ["Zion out → +7 min to Queen"],
      situation: "absence_beneficiary",
      pPlayTonight: 1,
    });
    expect(up[0]?.kind).toBe("ABSENCE");
    const down = minutesDeltaAngle({
      playerId: "2",
      playerName: "Y",
      position: "C",
      baselineMinutes: 28,
      forecastMinutes: 22,
      delta: -6,
      reasonChain: [],
      situation: "normal",
      pPlayTonight: 1,
    });
    expect(down[0]?.kind).toBe("ROLE");
  });

  it("hub passer high-assist big", () => {
    const logs: PlayerGameLog[] = [];
    for (let i = 0; i < 12; i++) {
      logs.push({
        gameId: `g${i}`,
        date: `2026-11-${String(i + 1).padStart(2, "0")}`,
        source: "espn" as const,
        minutes: 26,
        pts: 10,
        reb: 10,
        ast: 5,
        threes: 0.2,
      });
    }
    expect(isHubPasser(logs, "C")).toBe(true);
  });

  it("normalizeTeamMinutesTo240 scales", () => {
    const m = new Map([
      [
        "a",
        {
          playerId: "a",
          playerName: "A",
          position: "G",
          baselineMinutes: 30,
          forecastMinutes: 60,
          delta: 30,
          reasonChain: [],
          situation: "normal" as const,
          pPlayTonight: 1,
        },
      ],
    ]);
    normalizeTeamMinutesTo240(m);
    expect(teamMinutesTotal(m)).toBeLessThanOrEqual(240);
    expect(m.get("a")!.forecastMinutes).toBeLessThanOrEqual(42);
  });
});