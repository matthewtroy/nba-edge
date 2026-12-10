import path from "path";
import { describe, expect, it } from "vitest";
import { loadPlaybookFixture } from "../lib/playbook-fixture-harness";
import { filterPlaybookPool, playbookPlayFromLeg } from "../lib/playbook/apply";
import { passesFormGuard } from "../lib/form-guard";
import { buildMultis } from "../lib/multis";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { isQualifyingMainPlayAngleLeg } from "../lib/main-play-angle-lift";
import { legPriceAtBookie } from "../lib/single-bookie";
import { BUILDER_MIN_LEG_FAIR } from "../lib/playbook/builder-rung-gates";
import { PLAYBOOK_OFFICIAL_PRICE_MIN } from "../lib/playbook-official-eligibility";

const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/main-play-2026-12-11");

describe("Main Play rung floors — 2026-12-11 Hart / Embiid / Hartenstein", () => {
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

  it("builds Sportsbet Main Play on 10+ reb (not sub-1.30 fair 8+) with Hart and Embiid ast", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    const reason = built.notBuilt.find((n) => n.type === "mainPlay")?.reason ?? "";
    expect(main, reason).toBeTruthy();
    const bookie = main!.buildBookie ?? main!.bestBookie ?? "";
    expect(bookie).toBe("Sportsbet");
    const legs = main!.legs.map((id) => picks.find((p) => p.id === id)!);
    expect(legs.every((l) => isQualifyingMainPlayAngleLeg(l))).toBe(true);
    const names = legs.map((l) => l.playerName).sort();
    expect(names).toEqual(
      ["Isaiah Hartenstein", "Joel Embiid", "Josh Hart"].sort()
    );
    const hart = legs.find((l) => l.playerName === "Josh Hart")!;
    const embiid = legs.find((l) => l.playerName === "Joel Embiid")!;
    const hartenstein = legs.find((l) => l.playerName === "Isaiah Hartenstein")!;
    expect(hart.market).toBe("ast");
    expect(hart.line).toBeGreaterThanOrEqual(6);
    expect(embiid.market).toBe("ast");
    expect(embiid.line).toBeGreaterThanOrEqual(6);
    expect(hartenstein.market).toBe("reb");
    expect(hartenstein.line).toBeGreaterThanOrEqual(10);
    expect(hartenstein.fairPrice + 1e-9).toBeGreaterThanOrEqual(BUILDER_MIN_LEG_FAIR);
    for (const leg of legs) {
      const price = legPriceAtBookie(leg, bookie);
      expect(price, leg.id).toBeTruthy();
      expect(price! + 1e-9).toBeGreaterThanOrEqual(PLAYBOOK_OFFICIAL_PRICE_MIN);
      expect(leg.fairPrice + 1e-9).toBeGreaterThanOrEqual(BUILDER_MIN_LEG_FAIR);
      expect(playbookPlayFromLeg(leg)).toMatch(/R[124]/);
    }
  });

  it("builds Booster stepped from repaired Main Play", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    expect(main).toBeTruthy();
    const booster = built.bets.find((m) => m.type === "booster");
    const reason = built.notBuilt.find((n) => n.type === "booster")?.reason ?? "";
    expect(booster, reason).toBeTruthy();
    expect(booster!.legs.length).toBe(main!.legs.length);
    const byId = new Map(picks.map((p) => [p.id, p]));
    const boostLegs = booster!.legs.map((id) => byId.get(id)!);
    for (const leg of boostLegs) {
      expect(leg.fairPrice + 1e-9).toBeGreaterThanOrEqual(BUILDER_MIN_LEG_FAIR);
    }
  });
});