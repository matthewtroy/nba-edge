import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { buildMultis } from "../lib/multis";
import { hasValueAtBookie } from "../lib/value-at-bookie";
import { legPriceAtBookie } from "../lib/single-bookie";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function mkLeg(id: string, gameId: string, price: number, p = 0.68): PickLeg {
  const fair = 1.45;
  return {
    id,
    gameId,
    team: `A-${id}`,
    opponent: "B",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: p,
    fairPrice: fair,
    takeAt: fair * 1.08,
    starter: true,
    starterEligible: true,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    reasonLine: "8/10 hits at line",
    confluence: 2,
    signals: { PRICE: { active: true }, FORM: { active: true, label: "L10 65%" } },
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Ladbrokes: price },
    bestBookie: "Ladbrokes",
    bestPrice: price,
  } as PickLeg;
}

describe("Main Play 2–4 legs", () => {
  it("builds 2–4 legs with value @$2+ and at most one leg under $1.50", () => {
    const picks = [
      mkLeg("a", "g1", 2.25, 0.74),
      mkLeg("b", "g2", 2.22, 0.66),
      mkLeg("c", "g3", 2.28, 0.7),
      mkLeg("d", "g4", 2.3, 0.72),
      mkLeg("e", "g5", 1.48, 0.72),
    ];
    for (const p of picks) {
      if ((p.bookiePrices?.Ladbrokes ?? 0) >= 2) {
        p.fairPrice = 1.85;
        p.tags = ["Value", "High probability", `${PLAYBOOK_TAG_PREFIX}R2`];
      }
    }
    const { bets } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main).toBeDefined();
    expect(main!.legs.length).toBeGreaterThanOrEqual(2);
    expect(main!.legs.length).toBeLessThanOrEqual(4);
    const legs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    const bookie = main!.bestBookie ?? "Ladbrokes";
    const valueAt2 = legs.filter(
      (l) =>
        (legPriceAtBookie(l, bookie) ?? 0) >= 2 && hasValueAtBookie(l, bookie)
    );
    expect(valueAt2.length).toBeGreaterThanOrEqual(1);
    const under150 = legs.filter((l) => (legPriceAtBookie(l, bookie) ?? 99) < 1.5);
    expect(under150.length).toBeLessThanOrEqual(1);
  });
});