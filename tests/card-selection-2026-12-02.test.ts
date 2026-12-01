import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  loadPlaybookFixture,
  applyPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { filterPlaybookPool, playbookPlayFromLeg as playFrom } from "../lib/playbook/apply";
import { passesFormGuard } from "../lib/form-guard";
import { buildMultis } from "../lib/multis";
import { buildAngleFirstContext } from "../lib/angle-first-official";
const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");

describe("official card selection — 2026-12-02 fixtures", () => {
  const bundle = loadPlaybookFixture(FIX, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX);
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

  it("Joel Embiid pts 10 is not tagged playbook R1", () => {
    const emb = picks.find(
      (p) => p.playerName === "Joel Embiid" && p.market === "pts" && p.line === 10
    );
    expect(emb).toBeTruthy();
    expect(playFrom(emb!)).not.toBe("R1");
  });

  it("no long-term absence R3 (Powell→Giddey, Kawhi→Barnes)", () => {
    for (const p of picks) {
      if (playFrom(p) !== "R3") continue;
      const line = p.reasonLine ?? "";
      if (p.playerName === "Josh Giddey") expect(line).not.toMatch(/Powell/i);
      if (p.playerName === "Scottie Barnes") expect(line).not.toMatch(/Kawhi/i);
    }
  });

  it("Joel Embiid reb 10+ — eligible or documented gate", () => {
    const emb = picks.find(
      (p) => p.playerName === "Joel Embiid" && p.market === "reb" && p.line === 10
    );
    expect(emb).toBeTruthy();
    const play = playFrom(emb!);
    if (play) {
      expect(play).not.toBe("R1");
    } else {
      expect(emb!.reasonLine ?? "").toMatch(/return|Edey|reb/i);
    }
  });

  it("Main Play uses playbook-tagged legs only", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    expect(main).toBeTruthy();
    for (const id of main!.legs) {
      const leg = picks.find((p) => p.id === id);
      expect(leg).toBeTruthy();
      expect(playFrom(leg!)).not.toBeNull();
    }
  });

  it("Longshot builder omits $5+ leg prices (playbook band)", () => {
    const longshotReason =
      built.notBuilt.find((n) => n.type === "longshot")?.reason ?? "";
    expect(longshotReason).toMatch(/\$2–\$5/);
    const legsOver5 = pool.filter(
      (p) =>
        (p.bestPrice ?? 0) > 5 &&
        (p.market === "dd" || p.market === "td" || (p.market === "pts" && p.line >= 30))
    );
    const builtLong = built.bets.find((m) => m.type === "longshot");
    if (builtLong) {
      for (const id of builtLong.legs) {
        const leg = picks.find((p) => p.id === id);
        expect((leg?.bestPrice ?? 0) <= 5.01).toBe(true);
      }
    }
    expect(legsOver5.length).toBeGreaterThan(0);
  });

  it("no untagged leg on official multis", () => {
    for (const m of built.bets) {
      for (const id of m.legs) {
        const leg = picks.find((p) => p.id === id);
        expect(playFrom(leg!)).not.toBeNull();
      }
    }
  });
});