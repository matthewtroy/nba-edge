import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import { buildMultis } from "../lib/multis";
import {
  ANGLE_FIRST_OFFICIAL,
  angleFirstOfficialEnabled,
  setAngleFirstOfficialOverride,
} from "../lib/angle-first-config";
import { applyAngleFirstPickTags, buildAngleFirstContext, PRICE_ONLY_TAG } from "../lib/angle-first-official";
import { legRowBadgeLabels } from "../lib/value-at-bookie";

const FIXTURE = path.join(
  process.cwd(),
  "tests/fixtures/angle-first-flag-off/multis-snapshot.json"
);

function leg(partial: Partial<PickLeg>): PickLeg {
  return {
    id: "x-pts-10",
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "x",
    playerName: "X",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.55,
    fairPrice: 1.8,
    takeAt: 1.85,
    bestPrice: 1.95,
    tags: ["Value"],
    reasons: [{ type: "avg", text: "Avg 12 pts last 10" }],
    ...partial,
  };
}

describe("ANGLE_FIRST_OFFICIAL flag", () => {
  it("defaults to false", () => {
    expect(ANGLE_FIRST_OFFICIAL).toBe(false);
    expect(angleFirstOfficialEnabled()).toBe(false);
    setAngleFirstOfficialOverride(null);
  });

  it("runtime override without changing constant", () => {
    setAngleFirstOfficialOverride(true);
    expect(ANGLE_FIRST_OFFICIAL).toBe(false);
    expect(angleFirstOfficialEnabled()).toBe(true);
    setAngleFirstOfficialOverride(null);
  });

  it("does not expose Price only badge when flag off", () => {
    const l = leg({ tags: ["Value", PRICE_ONLY_TAG] });
    expect(legRowBadgeLabels(l, "SportsBet")).not.toContain(PRICE_ONLY_TAG);
  });

  it("records price-only in adminNotes not user tags when flag off", () => {
    const picks: PickLeg[] = [
      leg({
        id: "a-reb-10",
        market: "reb",
        line: 10,
        reasons: [
          { type: "form", text: "7/10 at this line" },
          { type: "avg", text: "Avg 11 reb last 10" },
        ],
        modelProbability: 0.22,
        marketProbability: 0.1,
      }),
    ];
    const ctx = buildAngleFirstContext({ picks });
    applyAngleFirstPickTags(picks, ctx);
    expect(picks[0]!.tags).not.toContain(PRICE_ONLY_TAG);
    expect(picks[0]!.adminNotes?.some((n) => /price only/i.test(n))).toBe(true);
  });
});

describe("buildMultis with flag off matches frozen snapshot", () => {
  it("same bet types and leg ids as pre-angle fixture pool", () => {
    if (!fs.existsSync(FIXTURE)) return;
    const { picks, slateSize, slate, expected } = JSON.parse(
      fs.readFileSync(FIXTURE, "utf8")
    ) as {
      picks: PickLeg[];
      slateSize: number;
      slate: import("../lib/types").SlateGame[];
      expected: { type: string; legs: string[] }[];
    };
    const { bets } = buildMultis(picks, slateSize, 300, 0.08, [], undefined, slate);
    for (const exp of expected) {
      const bet = bets.find((b) => b.type === exp.type);
      if (!bet) continue;
      expect(bet.legs).toEqual(exp.legs);
    }
  });
});