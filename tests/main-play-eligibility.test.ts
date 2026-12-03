import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import {
  mainPlayL10Within10pp,
  mainPlayHasValueOrHighProb,
  mainPlayStructuralOk,
  qualifiesMainPlayLeg,
  qualifiesMainPlayPoolLeg,
  gateLineViolation,
} from "../lib/main-play-eligibility";
import { mainPlayReasonBeyondRankAvg } from "../lib/leg-display";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

import { fixtureSlateDir } from "./public-data-fixture";

const DATA = fixtureSlateDir("2026-11-26");

function synth(overrides: Partial<PickLeg> & Pick<PickLeg, "id">): PickLeg {
  return {
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.73,
    fairPrice: 1.45,
    takeAt: 1.57,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "form", text: "7/10 at this line" },
      { type: "matchup", text: "Heat rank #4 in allowing pts to guards (avg. 18.0)" },
    ],
    starter: true,
    starterEligible: true,
    recentTenVsLine: Array(9).fill("hit").concat(["miss"]) as PickLeg["recentTenVsLine"],
    reasonLine: "7/10 hits at line · Soft defence rank 8",
    bookiePrices: { Ladbrokes: 2.08 },
    bestBookie: "Ladbrokes",
    bestPrice: 2.08,
    ...overrides,
  };
}

describe("main play leg eligibility", () => {
  it("SGA ast 5+ on tonight slate fails Main Play rules", () => {
    const picks = JSON.parse(
      fs.readFileSync(path.join(DATA, "picks.json"), "utf8")
    ) as PickLeg[];
    const sga = picks.find((p) => p.id === "4278073-ast-5");
    expect(sga).toBeTruthy();
    expect(mainPlayHasValueOrHighProb(sga!, "Ladbrokes")).toBe(false);
    expect(mainPlayL10Within10pp(sga!)).toBe(false);
    expect(mainPlayReasonBeyondRankAvg(sga!)).toBe(true);
    expect(qualifiesMainPlayLeg(sga!, "Ladbrokes")).toBe(false);
  });

  it("passes at 73% with 7/10 hits and High prob", () => {
    const leg = synth({ id: "high" });
    expect(mainPlayL10Within10pp(leg)).toBe(true);
    expect(qualifiesMainPlayLeg(leg, "Ladbrokes")).toBe(true);
  });

  it("Main Play and SGM gates allow 3pm 1+", () => {
    const leg1 = synth({ id: "sga1", market: "3pm", line: 1 });
    const leg2 = synth({ id: "sga3", market: "3pm", line: 2 });
    expect(gateLineViolation(leg1, false, { mainPlay: true })).toBeNull();
    expect(gateLineViolation(leg1, false)).toBeNull();
    expect(gateLineViolation(leg2, false)).toBeNull();
  });

  it("3pm 1+ qualifies Main Play structure", () => {
    const leg = synth({
      id: "threes",
      market: "3pm",
      line: 1,
      reasonLine: "7/10 hits at line · Pace top-8",
      bookiePrices: { Ladbrokes: 2.12 },
      bestPrice: 2.12,
    });
    expect(mainPlayStructuralOk(leg)).toBe(true);
    expect(qualifiesMainPlayLeg(leg, "Ladbrokes")).toBe(true);
  });

  it("passes Value at 66% with 6/10 and non-rank reason", () => {
    const leg = synth({
      id: "value",
      probability: 0.68,
      fairPrice: 1.45,
      tags: ["Value", `${PLAYBOOK_TAG_PREFIX}R2`],
      recentTenVsLine: [
        "hit",
        "hit",
        "hit",
        "hit",
        "hit",
        "hit",
        "hit",
        "miss",
        "miss",
        "miss",
      ],
      reasons: [
        { type: "form", text: "7/10 at this line" },
        { type: "matchup", text: "Heat rank #4 in allowing pts to guards (avg. 18.0)" },
      ],
      bookiePrices: { Ladbrokes: 1.72 },
      bestPrice: 1.72,
      takeAt: 1.57,
    });
    expect(mainPlayL10Within10pp(leg)).toBe(true);
    expect(mainPlayHasValueOrHighProb(leg, "Ladbrokes")).toBe(true);
    expect(qualifiesMainPlayPoolLeg(leg, "Ladbrokes")).toBe(true);
    expect(qualifiesMainPlayLeg(leg, "Ladbrokes")).toBe(true);
  });
});