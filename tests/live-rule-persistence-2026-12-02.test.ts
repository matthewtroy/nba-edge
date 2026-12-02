import path from "path";
import { describe, expect, it } from "vitest";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { legRuleChipFromLeg } from "../lib/leg-display";
import { freezeOfficialLegSnapshots } from "../lib/official-leg-snapshot";
import { playbookPlayFromLeg, PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { PickLeg } from "../lib/types";
import { setAbsenceAngleEngineOverride } from "../lib/absence-angle-config";

const FIX_1202 = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");
setAbsenceAngleEngineOverride(false);

function legs(
  picks: PickLeg[],
  player: string,
  market?: string,
  line?: number
): PickLeg[] {
  return picks.filter(
    (p) =>
      p.playerName === player &&
      (market == null || p.market === market) &&
      (line == null || p.line === line)
  );
}

function hasRuleAngle(leg: PickLeg): boolean {
  const chip = legRuleChipFromLeg(leg);
  if (chip && chip !== "No angle · price only") return true;
  if (leg.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))) return true;
  return (leg.reasons ?? []).some((r) =>
    /out|opponent|rebound pool|usage|ball-handler|steps in|without/i.test(r.text)
  );
}

describe("live rule reasons — 2026-12-02 fixture (433d07b)", () => {
  const bundle = loadPlaybookFixture(FIX_1202, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX_1202);

  it("Embiid reb carries rebound-pool / opponent absence (R2)", () => {
    const reb = legs(picks, "Joel Embiid", "reb", 7)[0];
    expect(reb).toBeTruthy();
    expect(playbookPlayFromLeg(reb!)).toBe("R2");
    expect(reb!.reasonLine ?? "").toMatch(/Edey|without|reb/i);
    expect(legRuleChipFromLeg(reb!)).toMatch(/Playbook R2/);
  });

  it("Jalen Johnson ast carries ball-handler angle (CJ McCollum out)", () => {
    const leg = legs(picks, "Jalen Johnson", "ast", 3)[0];
    expect(leg).toBeTruthy();
    const play = playbookPlayFromLeg(leg!);
    const why = `${leg!.reasonLine ?? ""} ${leg!.reasons?.map((r) => r.text).join(" ")}`;
    expect(play === "R4" || /McCollum|create via|allowing ast/i.test(why)).toBe(true);
    if (play === "R4") {
      expect(legRuleChipFromLeg(leg!)).toMatch(/Playbook R4/);
    }
  });

  it("Ayo Dosunmu — usage angle (LaMelo out)", () => {
    const leg =
      legs(picks, "Ayo Dosunmu", "pts", 20)[0] ??
      legs(picks, "Ayo Dosunmu", "pts", 10)[0] ??
      legs(picks, "Ayo Dosunmu", "ast", 3)[0];
    expect(leg).toBeTruthy();
    const play = playbookPlayFromLeg(leg!);
    const why = `${leg!.reasonLine ?? ""} ${leg!.reasons?.map((r) => r.text).join(" ")}`;
    expect(play === "R3" || /LaMelo|out|usage|allowing pts/i.test(why)).toBe(true);
    expect(legRuleChipFromLeg(leg!) || why.trim()).not.toBe("");
  });

  it("Davion Mitchell — ball-handler (Tre Donaldson out)", () => {
    const leg = legs(picks, "Davion Mitchell", "ast", 5)[0];
    expect(leg).toBeTruthy();
    expect(playbookPlayFromLeg(leg!)).toBe("R4");
    expect(leg!.reasonLine).toMatch(/Donaldson|create via/i);
    expect(legRuleChipFromLeg(leg!)).toMatch(/Playbook R4/);
  });

  it("official legSnapshots would persist tags + reasonLine (not form-only)", () => {
    const tagged = picks.filter((p) => p.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))).slice(0, 6);
    expect(tagged.length).toBeGreaterThan(0);
    const fakeMulti = {
      type: "mainPlay" as const,
      label: "Main Play",
      legs: tagged.map((p) => p.id),
      combinedProbability: 0.2,
      combinedFairPrice: 5,
      combinedTakeAt: 5.4,
      bestBookie: "Sportsbet",
      bestBookieTotal: 8,
      stakeUnits: 2,
      summary: "test",
    };
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const snaps = freezeOfficialLegSnapshots([fakeMulti], picksById, picks);
    for (const id of fakeMulti.legs) {
      const snap = snaps[id]!;
      const src = picksById.get(id)!;
      expect(snap.tags?.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))).toBe(true);
      expect(snap.reasonLine).toBe(src.reasonLine);
      expect(snap.reasonLine).not.toMatch(/^(\d+\/\d+|\d+\/\d+ Q1|Avg \d)/);
    }
  });
});