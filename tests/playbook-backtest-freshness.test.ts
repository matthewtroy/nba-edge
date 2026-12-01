import { describe, expect, it } from "vitest";
import { accumulatePlaybookFreshnessRows } from "../lib/playbook/backtest-freshness";
import type { PickLeg } from "../lib/types";

describe("playbook backtest NEW vs ESTABLISHED", () => {
  it("splits rows by freshness tag", () => {
    const picks: PickLeg[] = [
      {
        id: "a",
        gameId: "g",
        team: "T",
        opponent: "O",
        playerId: "1",
        playerName: "A",
        headshotUrl: "",
        market: "reb",
        line: 5,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 1.5,
        tags: ["playbook:R2", "absence-freshness:NEW"],
        reasons: [],
      },
      {
        id: "b",
        gameId: "g",
        team: "T",
        opponent: "O",
        playerId: "2",
        playerName: "B",
        headshotUrl: "",
        market: "reb",
        line: 5,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 1.5,
        tags: ["playbook:R2", "absence-freshness:ESTABLISHED"],
        reasons: [],
      },
    ];
    const map = new Map([
      ["a", { result: "hit" as const, price: 2 }],
      ["b", { result: "miss" as const, price: 2 }],
    ]);
    const rows = accumulatePlaybookFreshnessRows(picks, map);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.freshness === "NEW")?.hits).toBe(1);
    expect(rows.find((r) => r.freshness === "ESTABLISHED")?.hits).toBe(0);
  });
});