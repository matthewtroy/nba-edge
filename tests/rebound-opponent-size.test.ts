import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  applyOpponentSizeRules,
  evaluateOpponentSizeRebLeg,
  legHasAbsenceOrAngleTag,
  OPPONENT_SIZE_TAG,
  opponentSizeRebAudit,
} from "../lib/leg-rules/opponent-size";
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

const PICKS_TAB_REPAIR_FIXTURE = path.join(
  import.meta.dirname,
  "fixtures/picks-tab-repair-2026-12-06"
);

describe("opponent size — evidence-based exclusion", () => {
  it("excludes only when all three gates pass (2026-12-06 Derrick White @ DET)", () => {
    const bundle = loadSlateRepairBundle(PICKS_TAB_REPAIR_FIXTURE, "2026-12-06");
    const picks = picksForPicksTabFreeze(bundle);
    const leg = picks.find((p) => p.id === "3078576-reb-3")!;
    expect(leg.tags).toContain(OPPONENT_SIZE_TAG);
    expect(leg.negativeRuleExcluded).toBe(true);
    const ev = evaluateOpponentSizeRebLeg({ leg, picks, ...bundle });
    expect(ev.topReboundersAvailable).toBe(true);
    expect(ev.stiffDefense).toBe(true);
    expect(ev.noAngleTag).toBe(true);
  });

  it("2026-12-06: Deni Avdija 7+ reb not opponent-size excluded", () => {
    const bundle = loadSlateRepairBundle(PICKS_TAB_REPAIR_FIXTURE, "2026-12-06");
    const picks = picksForPicksTabFreeze(bundle);
    const leg = picks.find(
      (p) => p.playerName === "Deni Avdija" && p.market === "reb" && p.line === 7
    )!;
    expect(leg.tags.includes(OPPONENT_SIZE_TAG)).toBe(false);
    expect(leg.negativeRuleExcluded).not.toBe(true);
    const frozen = freezePicksTabLegs({ picks, multis: bundle.multis });
    expect(frozen.some((f) => f.id === "4683021-reb-7")).toBe(true);
  });

  it("2026-12-06: Donovan Clingan reb legs not opponent-size excluded", () => {
    const bundle = loadSlateRepairBundle(PICKS_TAB_REPAIR_FIXTURE, "2026-12-06");
    const picks = picksForPicksTabFreeze(bundle);
    const clinganReb = picks.filter(
      (p) => p.playerName === "Donovan Clingan" && p.market === "reb"
    );
    expect(clinganReb.length).toBeGreaterThan(0);
    for (const leg of clinganReb) {
      expect(leg.tags.includes(OPPONENT_SIZE_TAG)).toBe(false);
    }
    const frozen = freezePicksTabLegs({ picks, multis: bundle.multis });
    expect(frozen.some((f) => f.playerName === "Donovan Clingan" && f.market === "reb")).toBe(
      true
    );
  });

  it("angle-tagged reb legs are never excluded by opponent-size", () => {
    const bundle = loadSlateRepairBundle(PICKS_TAB_REPAIR_FIXTURE, "2026-12-06");
    const picks = picksForPicksTabFreeze(bundle);
    const angleReb = picks.filter(
      (p) =>
        p.market === "reb" &&
        p.line >= 3 &&
        legHasAbsenceOrAngleTag(p)
    );
    expect(angleReb.length).toBeGreaterThan(5);
    for (const leg of angleReb) {
      expect(leg.tags.includes(OPPONENT_SIZE_TAG)).toBe(false);
    }
  });

  it("synthetic: playbook R2 reb skips exclusion even with stiff matchup signals", () => {
    const picks: PickLeg[] = [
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
        tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
        reasons: [],
      } as PickLeg,
    ];
    applyOpponentSizeRules({
      picks,
      logsByPlayer: new Map(),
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
    expect(picks[0]!.tags.includes(OPPONENT_SIZE_TAG)).toBe(false);
    expect(legHasAbsenceOrAngleTag(picks[0]!)).toBe(true);
  });

  it("playbook fixture: not every reb leg is opponent-size excluded", () => {
    const bundle = loadPlaybookFixture();
    const picks = applyPlaybookFixture(bundle);
    const reb = picks.filter((p) => p.market === "reb");
    const tagged = reb.filter((p) => p.tags.includes(OPPONENT_SIZE_TAG));
    expect(reb.length).toBeGreaterThan(3);
    expect(tagged.length).toBeLessThan(reb.length);
  });
});

describe("resultsAngleLabel — playbook tags", () => {
  it("maps playbook:R2 to R2 not Other", () => {
    expect(resultsAngleLabel([`${PLAYBOOK_TAG_PREFIX}R2`, "Value"])).toBe("R2");
    expect(resultsAngleLabel([`${PLAYBOOK_TAG_PREFIX}R1`])).toBe("R1");
    expect(resultsAngleLabel(["R1 rate"])).toBe("R1 rate");
  });
});

describe("2026-12-06 / 2026-12-07 data — opponent size + picks tab", () => {
  const root = process.cwd();

  for (const slateDate of ["2026-12-06", "2026-12-07"] as const) {
    it(`${slateDate}: minority of reb legs opponent-size tagged`, () => {
      const cachePath = path.join(root, "public/data", slateDate, "picks.json");
      if (!fs.existsSync(cachePath)) {
        restorePersistedDataFromBranch(root);
      }
      if (!fs.existsSync(cachePath)) return;
      const bundle = loadSlateRepairBundle(root, slateDate);
      const forFreeze = picksForPicksTabFreeze(bundle);
      const audit = opponentSizeRebAudit({
        picks: forFreeze,
        logsByPlayer: bundle.logsByPlayer,
        slate: bundle.slate,
        injuries: bundle.injuries,
        cache: bundle.cache,
      });
      expect(audit.total).toBeGreaterThan(20);
      expect(audit.tagged).toBeLessThan(audit.total * 0.5);
      expect(audit.tagged).toBe(audit.rows.length);

      const negAudit = auditNegativeExclusionRules(bundle);
      const oppReb = negAudit.find((r) => r.rule === OPPONENT_SIZE_TAG && r.market === "reb");
      expect(oppReb).toBeTruthy();
      expect((oppReb!.tagged / oppReb!.total) * 100).toBeLessThan(50);
    });
  }

  it("picksTab freeze includes reb legs at Sportsbet prices", () => {
    const cachePath = path.join(root, "public/data", "2026-12-07", "picks.json");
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