import path from "path";
import { describe, expect, it } from "vitest";
import { loadPlaybookFixture } from "../lib/playbook-fixture-harness";
import { filterPlaybookPool, playbookPlayFromLeg } from "../lib/playbook/apply";
import { passesFormGuard } from "../lib/form-guard";
import { buildMultis } from "../lib/multis";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { isQualifyingMainPlayAngleLeg } from "../lib/main-play-angle-lift";

const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/main-play-2026-12-11");

describe("Main Play angle-first — 2026-12-11 slate shape", () => {
  const bundle = loadPlaybookFixture(FIX, "2026-12-11");
  const picks = bundle.picks;
  const pool = filterPlaybookPool(picks.filter(passesFormGuard));
  const ctx = buildAngleFirstContext({
    picks: pool,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
  const built = buildMultis(
    pool,
    bundle.slate.length,
    300,
    0.08,
    [],
    bundle.logsByPlayer,
    bundle.slate,
    ctx
  );

  it("builds Sportsbet Main Play with three angle legs (not Betr value-only)", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    const reason = built.notBuilt.find((n) => n.type === "mainPlay")?.reason ?? "";
    expect(main, reason).toBeTruthy();
    expect(main!.buildBookie ?? main!.bestBookie).toBe("Sportsbet");
    expect(main!.summary).toMatch(/\d+ angle/);
    expect(main!.summary).not.toMatch(/^0 angle \+ 3 value/);
    const legs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    expect(legs.every((l) => isQualifyingMainPlayAngleLeg(l))).toBe(true);
    const names = legs.map((l) => l.playerName).sort();
    expect(names).toEqual(
      ["Isaiah Hartenstein", "Joel Embiid", "Josh Hart"].sort()
    );
    expect(legs.find((l) => l.playerName === "Josh Hart")?.market).toBe("ast");
    expect(legs.find((l) => l.playerName === "Joel Embiid")?.market).toBe("ast");
    expect(legs.find((l) => l.playerName === "Isaiah Hartenstein")?.market).toBe(
      "reb"
    );
    for (const leg of legs) {
      expect(playbookPlayFromLeg(leg)).toMatch(/R[124]/);
    }
  });
});