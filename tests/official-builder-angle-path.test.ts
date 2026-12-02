import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { buildMultis } from "../lib/multis";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg } from "../lib/types";
import { ensureSupportivePicks } from "./helpers/supportive-picks";
import { qualifiesCardBuilderLeg } from "../lib/builder-leg-eligibility";
import { qualifiesPlaybookDoubleUpStructural } from "../lib/playbook-official-eligibility";

function angleLeg(
  id: string,
  gameId: string,
  price: number,
  fair: number,
  opts?: Partial<PickLeg>
): PickLeg {
  return {
    id,
    gameId,
    team: "T",
    opponent: "O",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 1 / fair,
    fairPrice: fair,
    takeAt: fair * 1.08,
    starter: true,
    starterEligible: true,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R3`],
    reasons: [
      { type: "injury", text: "J. Star out → usage" },
      { type: "form", text: "7/10 at this line" },
    ],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Sportsbet: price, PointsBet: price },
    bestPrice: price,
    bestBookie: "Sportsbet",
    ...opts,
  };
}

describe("official angle-first builders", () => {
  it("15% playbook-tagged slate still builds Main via angle path", () => {
    const tagged = [0, 1, 2, 3].map((i) =>
      angleLeg(`t${i}`, `g${i}`, 2.05, 1.45)
    );
    const untagged: PickLeg[] = [0, 1].map((i) => ({
      ...angleLeg(`u${i}`, `gx${i}`, 2.5, 1.4),
      tags: ["Value"],
      fairPrice: 1.4,
    }));
    const picks = ensureSupportivePicks([...tagged, ...untagged]);
    const { bets } = buildMultis(picks, 6);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main).toBeTruthy();
    expect(main!.legs.length).toBeGreaterThanOrEqual(2);
  });

  it("multis.ts does not call legMeetsBookieEdge in builder pools", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).not.toMatch(/legMeetsBookieEdge/);
    expect(src).not.toMatch(/playbookOfficialPoolActive/);
    expect(src).not.toMatch(/multiPlaybookOfficial/);
  });

  it("rejects longshot combo under $8", () => {
    const legs = [0, 1].map((i) =>
      angleLeg(`l${i}`, `g${i}`, 3.5, 1.2, {
        market: "dd",
        line: 1,
        probability: 0.35,
        fairPrice: 2.85,
      })
    );
    const { bets, notBuilt } = buildMultis(ensureSupportivePicks(legs), 2);
    expect(bets.find((b) => b.type === "longshot")).toBeFalsy();
    expect(notBuilt.some((n) => n.type === "longshot")).toBe(true);
  });

  it("form-only leg is not Double Up structural", () => {
    const formOnly = angleLeg("f", "g1", 1.95, 1.42);
    formOnly.reasons = [{ type: "form", text: "8/10 at this line" }];
    expect(qualifiesPlaybookDoubleUpStructural(formOnly)).toBe(false);
  });
});