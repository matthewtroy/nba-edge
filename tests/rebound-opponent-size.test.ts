import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { applyOpponentSizeRules, OPPONENT_SIZE_TAG } from "../lib/leg-rules/opponent-size";
import { auditNegativeExclusionRules } from "../lib/leg-rules/negative-exclusion-audit";
import { resultsAngleLabel } from "../lib/results-angle-label";
import {
  eligiblePicksTabLegs,
  freezePicksTabLegs,
} from "../lib/picks-tab-freeze";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import {
  loadPlaybookFixture,
  applyPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch";
import {
  loadSlateRepairBundle,
  picksForPicksTabFreeze,
} from "../lib/picks-tab-repair-context";
import type { PickLeg, SlateGame } from "../lib/types";

describe("opponent size — selective exclusion", () => {
  it("marks a genuine big-vs-big rebound clash", () => {
    const picks: PickLeg[] = [
      {
        id: "a",
        gameId: "g1",
        team: "Away",
        playerId: "p1",
        playerName: "Big Opp",
        market: "reb",
        line: 8,
        probability: 0.5,
        fairPrice: 1.9,
        tags: [],
        reasons: [],
      } as PickLeg,
      {
        id: "b",
        gameId: "g1",
        team: "Home",
        playerId: "p2",
        playerName: "Rebounder",
        market: "reb",
        line: 10,
        probability: 0.45,
        fairPrice: 2.1,
        tags: [],
        reasons: [],
      } as PickLeg,
    ];
    const logs = new Map([
      [
        "p1",
        [
          { date: "2026-12-01", minutes: 32, reb: 12, pts: 10, ast: 2, threes: 0 },
          { date: "2026-11-30", minutes: 30, reb: 11, pts: 8, ast: 1, threes: 0 },
        ],
      ],
      [
        "p2",
        [{ date: "2026-12-01", minutes: 28, reb: 6, pts: 14, ast: 3, threes: 1 }],
      ],
    ]);
    applyOpponentSizeRules({
      picks,
      logsByPlayer: logs,
      slate: [
        {
          id: "g1",
          homeTeam: "Home",
          awayTeam: "Away",
          homeTeamId: "1",
          awayTeamId: "2",
          startTime: "2026-12-02T00:00:00.000Z",
        } as SlateGame,
      ],
    });
    const homeReb = picks.find((p) => p.id === "b")!;
    expect(homeReb.tags).toContain(OPPONENT_SIZE_TAG);
    expect(homeReb.negativeRuleExcluded).toBe(true);
  });

  it("playbook fixture: not every reb leg is opponent-size excluded", () => {
    const bundle = loadPlaybookFixture();
    const picks = applyPlaybookFixture(bundle);
    const reb = picks.filter((p) => p.market === "reb");
    const tagged = reb.filter((p) => p.tags.includes(OPPONENT_SIZE_TAG));
    expect(reb.length).toBeGreaterThan(3);
    expect(tagged.length).toBeLessThan(reb.length);
  });

  it("playbook fixture: Walker Kessler vs Sengun still excluded", () => {
    const bundle = loadPlaybookFixture();
    const picks = applyPlaybookFixture(bundle);
    const k = picks.find((p) => p.playerName === "Walker Kessler" && p.market === "reb" && p.line === 10)!;
    expect(k.negativeRuleExcluded).toBe(true);
    expect(k.tags).toContain(OPPONENT_SIZE_TAG);
  });
});

describe("resultsAngleLabel — playbook tags", () => {
  it("maps playbook:R2 to R2 not Other", () => {
    expect(resultsAngleLabel([`${PLAYBOOK_TAG_PREFIX}R2`, "Value"])).toBe("R2");
    expect(resultsAngleLabel([`${PLAYBOOK_TAG_PREFIX}R1`])).toBe("R1");
    expect(resultsAngleLabel(["R1 rate"])).toBe("R1 rate");
  });
});

describe("2026-12-07 data — opponent size + picks tab", () => {
  const root = process.cwd();
  const cachePath = path.join(root, "public/data/2026-12-07/picks.json");

  it("reb legs are not all opponent-size tagged", () => {
    if (!fs.existsSync(cachePath)) {
      restorePersistedDataFromBranch(root);
    }
    if (!fs.existsSync(cachePath)) return;
    const bundle = loadSlateRepairBundle(root, "2026-12-07");
    const forFreeze = picksForPicksTabFreeze(bundle);
    const reb = forFreeze.filter((p) => p.market === "reb");
    const tagged = reb.filter((p) => p.tags.includes(OPPONENT_SIZE_TAG));
    expect(reb.length).toBeGreaterThan(50);
    expect(tagged.length).toBeLessThan(reb.length * 0.5);

    const audit = auditNegativeExclusionRules(bundle);
    const oppReb = audit.find((r) => r.rule === OPPONENT_SIZE_TAG && r.market === "reb");
    expect(oppReb).toBeTruthy();
    expect((oppReb!.tagged / oppReb!.total) * 100).toBeLessThan(50);

    for (const row of audit) {
      if (row.total < 5) continue;
      const pct = (row.tagged / row.total) * 100;
      if (row.rule === OPPONENT_SIZE_TAG && pct > 50) {
        throw new Error(`${row.rule} tags ${pct}% of ${row.market}`);
      }
    }
  });

  it("picksTab freeze includes reb legs at Sportsbet prices", () => {
    if (!fs.existsSync(cachePath)) {
      restorePersistedDataFromBranch(root);
    }
    if (!fs.existsSync(cachePath)) return;
    const bundle = loadSlateRepairBundle(root, "2026-12-07");
    const forFreeze = picksForPicksTabFreeze(bundle);
    const frozen = freezePicksTabLegs({ picks: forFreeze, multis: bundle.multis });
    expect(frozen.some((f) => f.market === "reb")).toBe(true);
    const eligible = eligiblePicksTabLegs({ picks: forFreeze, multis: bundle.multis });
    expect(eligible.some((l) => l.market === "reb")).toBe(true);
    expect(frozen.some((f) => f.angle !== "Other")).toBe(true);
    expect(frozen.some((f) => ["R2", "R3", "R4", "R1"].includes(f.angle))).toBe(true);
  });
});