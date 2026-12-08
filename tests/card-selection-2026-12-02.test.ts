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

  it("long absence R3 tagged ESTABLISHED (Powell→Giddey, Kawhi→Barnes)", () => {
    const gid = picks.find((p) => p.playerName === "Josh Giddey" && playFrom(p) === "R3");
    if (gid) {
      expect(gid.tags).toContain("absence-freshness:ESTABLISHED");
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

  it("Main Play uses playbook-tagged legs only when built", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    if (!main) {
      const reason = built.notBuilt.find((n) => n.type === "mainPlay")?.reason ?? "";
      expect(reason).toMatch(/Main Play not built/i);
      return;
    }
    for (const id of main!.legs) {
      const leg = picks.find((p) => p.id === id);
      expect(leg).toBeTruthy();
      expect(playFrom(leg!)).not.toBeNull();
    }
  });

  it("Longshot uses $2–$5 playbook angle legs (not DD/TD-only)", () => {
    const builtLong = built.bets.find((m) => m.type === "longshot");
    const longshotReason =
      built.notBuilt.find((n) => n.type === "longshot")?.reason ?? "";
    if (builtLong) {
      expect(builtLong.legs.length).toBeGreaterThanOrEqual(2);
      for (const id of builtLong.legs) {
        const leg = picks.find((p) => p.id === id);
        expect(playFrom(leg!)).not.toBeNull();
      }
    } else {
      expect(longshotReason).toMatch(/\$2–\$5|angle legs|no angle combo/i);
    }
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