import { describe, expect, it } from "vitest";
import { formatHeadlineAbsence } from "../lib/absence-angle-engine";
import {
  applyReturningTeammateExclusions,
  scrubNegativeRuleReasons,
} from "../lib/leg-rules/negative-exclusions";
import { applyBookieDisagreementRules } from "../lib/leg-rules/bookie-disagreement";
import { formReasonFromLeg, avgReasonFromLeg } from "../lib/leg-reason-minimum";
import { PRICES_PENDING_LABEL, slateOddsAvailabilityNote } from "../lib/slate-odds-ui";
import {
  legReasonBulletClass,
  legReasonLineUi,
  legReasonTone,
} from "../src/lib/leg-reason-ui";
import type { MetaJson, PickLeg } from "../lib/types";

const logs = [
  {
    gameId: "1",
    date: "2026-11-01",
    minutes: 30,
    pts: 12,
    reb: 5,
    ast: 6,
    threes: 1,
    teamId: "t",
    opponentTeamId: "o",
  },
  {
    gameId: "2",
    date: "2026-11-02",
    minutes: 32,
    pts: 14,
    reb: 4,
    ast: 7,
    threes: 2,
    teamId: "t",
    opponentTeamId: "o",
  },
];

describe("reasoning copy rewrite", () => {
  it("plain absence headline", () => {
    const line = formatHeadlineAbsence({
      absentName: "Cade Cunningham",
      beneficiaryName: "Daniss Jenkins",
      without: logs as never[],
      baseline: logs as never[],
      stat: "ast",
    });
    expect(line).toMatch(/^Cunningham out →/);
    expect(line).toMatch(/[\d.]+ ast in \d+ games? without him/);
    expect(line).toMatch(/\(vs [\d.]+ avg\)/);
  });

  it("plain form lines", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.55,
      fairPrice: 1.8,
      takeAt: 2,
      tags: [],
      reasons: [],
      recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "miss"],
    };
    expect(formReasonFromLeg(leg)).toBe("Hit this line in 5 of last 6");
  });

  it("bookie disagreement tag only, no reason line", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.85,
      fairPrice: 1.2,
      takeAt: 1.5,
      bestPrice: 2,
      tags: [],
      reasons: [],
    };
    applyBookieDisagreementRules([leg]);
    expect(leg.tags).toContain("Bookie disagreement");
    expect(leg.reasons?.some((r) => /bookie disagreement/i.test(r.text))).toBe(false);
  });

  it("returning teammate downside excludes without Why copy", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.55,
      fairPrice: 1.8,
      takeAt: 2,
      tags: [],
      reasons: [{ type: "roleRisk", text: "Role risk: Ball may return" }],
      roleMinutesDropPct: 0.2,
    };
    applyReturningTeammateExclusions([leg]);
    expect(leg.negativeRuleExcluded).toBe(true);
    expect(leg.reasons?.some((r) => /role risk/i.test(r.text))).toBe(false);
  });

  it("reason UI tones", () => {
    expect(legReasonTone("Powell out → Giddey 12.3 ast in 6 games without him (vs 8.0 avg), 31 min")).toBe(
      "help"
    );
    expect(legReasonTone("Role risk: x")).toBe("risk");
    expect(legReasonTone("Hit this line in 7 of last 10")).toBe("neutral");
    expect(legReasonLineUi("Hit this line in 7 of last 10").className).toMatch(/sky-300/);
    expect(
      legReasonLineUi(
        "Powell out → Giddey 12.3 ast in 6 games without him (vs 8.0 avg), 31 min"
      ).className
    ).toMatch(/price-green/);
    expect(legReasonBulletClass("help")).toMatch(/price-green/);
    expect(legReasonBulletClass("risk")).toMatch(/red-400/);
    expect(legReasonBulletClass("neutral")).toMatch(/sky-400/);
  });

  it("prices pending label", () => {
    expect(PRICES_PENDING_LABEL).toBe("Prices not out yet");
    const meta = { slatePublicationStatus: "draft" } as MetaJson;
    const leg: PickLeg = {
      id: "a",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 20,
      probability: 0.6,
      fairPrice: 1.6,
      takeAt: 1.73,
      tags: [],
      reasons: [],
    };
    expect(slateOddsAvailabilityNote(meta, [leg])).toBe("Prices not out yet");
  });

  it("scrubs fair % from stored reasons", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.55,
      fairPrice: 1.8,
      takeAt: 2,
      tags: [],
      reasons: [{ type: "price", text: "Price +12% vs fair at Sportsbet" }],
    };
    scrubNegativeRuleReasons([leg]);
    expect(leg.reasons).toHaveLength(0);
  });
});