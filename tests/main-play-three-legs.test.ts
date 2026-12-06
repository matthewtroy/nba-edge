import { describe, expect, it } from "vitest";
import { buildMultis } from "../lib/multis";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function leg(
  id: string,
  gameId: string,
  price: number,
  bookie = "PointsBet"
): PickLeg {
  const probability = 0.62;
  const fairPrice = Math.round((1 / probability) * 100) / 100;
  return {
    id,
    gameId,
    team: `T-${id}`,
    opponent: "O",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability,
    modelProbability: probability,
    fairPrice,
    takeAt: Math.round(fairPrice * 1.08 * 100) / 100,
    bestPrice: price,
    bestBookie: bookie,
    bookiePrices: { [bookie]: price },
    tags: ["Value", "High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    reasonLine: "8/10 hits at line · Soft defence rank 8",
    starter: true,
    starterEligible: true,
    recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "hit", "hit", "hit", "miss", "miss"],
  };
}

describe("Main Play is three legs with no combined floor", () => {
  it("builds a 3-leg Main Play under $8", () => {
    const picks = [0, 1, 2].map((i) => leg(`p${i}`, `g${i}`, 1.8));
    const { bets, notBuilt } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main, notBuilt.find((n) => n.type === "mainPlay")?.reason).toBeTruthy();
    expect(main!.legs).toHaveLength(3);
    expect(main!.bestBookieTotal!).toBeLessThan(8);
    expect(main!.bestBookieTotal!).toBeCloseTo(1.8 ** 3, 2);
  });

  it("rejects a 2-leg combo", () => {
    const picks = [0, 1].map((i) => leg(`p${i}`, `g${i}`, 2.2));
    const { bets, notBuilt } = buildMultis(picks, 8);
    expect(bets.find((b) => b.type === "mainPlay")).toBeUndefined();
    expect(notBuilt.find((n) => n.type === "mainPlay")?.reason).toMatch(/3/);
  });

  it("rejects a leg priced under $1.50", () => {
    const picks = [leg("a", "g0", 2.1), leg("b", "g1", 2.1), leg("c", "g2", 1.4)];
    const { bets, notBuilt } = buildMultis(picks, 8);
    expect(bets.find((b) => b.type === "mainPlay")).toBeUndefined();
    const reason = notBuilt.find((n) => n.type === "mainPlay")?.reason ?? "";
    expect(reason).toMatch(/\$1\.50|fewer than 3/i);
  });
});
