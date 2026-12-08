import { describe, expect, it } from "vitest";
import { diffNewsEvents } from "../lib/news-events";
import { injuryChangeIsUpgrade } from "../lib/fast-injury-alert-copy";
import { detectFastInjuryChanges } from "../lib/fast-injury-notify";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";

function inj(status: string): InjuryEntry {
  return {
    playerId: "p1",
    playerName: "Test Star",
    teamId: "t1",
    teamName: "Team",
    gameId: "g1",
    status: status as InjuryEntry["status"],
    source: "NBA",
    updatedAt: "2026-12-08",
  };
}

describe("news diff for fast injury lane", () => {
  const logs = new Map<string, PlayerGameLog[]>([
    [
      "p1",
      Array.from({ length: 20 }, (_, i) => ({
        gameId: `g${i}`,
        minutes: 32,
        pts: 20,
        reb: 8,
        ast: 5,
        teamId: "t1",
      })),
    ],
  ]);

  it("emits event on Q to Doubtful", () => {
    const prev = [inj("Questionable")];
    const next = [inj("Doubtful")];
    const events = diffNewsEvents({
      previous: prev,
      next,
      hadPrevious: true,
      at: "2026-12-08T10:00:00.000Z",
      logsByPlayer: logs,
      teamIdByPlayer: new Map([["p1", "t1"]]),
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.toStatus).toBe("Doubtful");
  });

  it("treats cleared official absence as upgrade in fast diff", () => {
    expect(injuryChangeIsUpgrade("Questionable", "Available")).toBe(true);
    const changes = detectFastInjuryChanges({
      priorByPlayer: { p1: "Questionable" },
      current: [inj("Available")],
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]!.injury.status).toBe("Available");
  });
});