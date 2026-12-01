import { describe, expect, it } from "vitest";
import path from "path";
import { RUNGS } from "../lib/pricing";
import { buildMultis } from "../lib/multis";
import { loadPlaybookFixture, applyPlaybookFixture } from "../lib/playbook-fixture-harness";
import { freezeOfficialLegSnapshots } from "../lib/official-leg-snapshot";

const FIX_1202 = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");

describe("bet365 Q1 ladder rungs", () => {
  it("uses pts 3/5/7/10 and reb/ast 1/3/5", () => {
    expect(RUNGS.q1pts).toEqual([3, 5, 7, 10]);
    expect(RUNGS.q1reb).toEqual([1, 3, 5]);
    expect(RUNGS.q1ast).toEqual([1, 3, 5]);
  });

  it("live Q1 multi legs sit on ladder rungs after model + freeze", () => {
    const bundle = loadPlaybookFixture(FIX_1202, "2026-12-02");
    const picks = applyPlaybookFixture(bundle);
    const q1Picks = picks.filter((p) => p.market.startsWith("q1") && p.bookiePrices);
    for (const leg of q1Picks) {
      const rungs = RUNGS[leg.market as keyof typeof RUNGS];
      expect(rungs, leg.id).toContain(leg.line);
    }
    const { bets } = buildMultis(
      picks.filter((p) => p.tags.some((t) => t.startsWith("playbook:"))),
      bundle.slate.length,
      300,
      0.08,
      [],
      bundle.logsByPlayer,
      bundle.slate
    );
    const q1 = bets.find((b) => b.type === "q1Multi");
    if (!q1) return;
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const snaps = freezeOfficialLegSnapshots([q1], picksById, picks);
    for (const id of q1.legs) {
      const leg = picksById.get(id)!;
      expect(leg.market.startsWith("q1")).toBe(true);
      expect(RUNGS[leg.market as keyof typeof RUNGS]).toContain(leg.line);
      expect(snaps[id]?.line).toBe(leg.line);
      expect(snaps[id]?.line).not.toBe(2);
    }
  });
});