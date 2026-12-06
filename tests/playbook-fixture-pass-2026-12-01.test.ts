import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
  playbookFixtureRoot,
} from "../lib/playbook-fixture-harness";
import { playbookPlayFromLeg } from "../lib/playbook/apply";
import { multiHasClash } from "../lib/clash";
import { legsClash } from "../lib/clash";
import type { PickLeg } from "../lib/types";
import { legRuleChipFromLeg } from "../lib/leg-display";
import { pickMultiLegSubsetResolved } from "../lib/same-game-leg-resolve";
import { STARTER_REPLACED_TAG } from "../lib/leg-rules/starter-replaced";
import { probabilityLadderViolations } from "../lib/model-probability-ladder";
import { peckingVerdictForLeg } from "../lib/pecking-order";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { setAbsenceAngleEngineOverride } from "../lib/absence-angle-config";

const FIX = playbookFixtureRoot();
setAbsenceAngleEngineOverride(false);

function legs(picks: PickLeg[], player: string, market?: string, line?: number) {
  return picks.filter(
    (p) =>
      p.playerName === player &&
      (market == null || p.market === market) &&
      (line == null || p.line === line)
  );
}

function taggedPlay(picks: PickLeg[], player: string, market: string, line: number) {
  const leg = legs(picks, player, market, line)[0];
  expect(leg).toBeTruthy();
  return playbookPlayFromLeg(leg!);
}

describe("playbook fixture pass 2026-12-01", () => {
  const bundle = loadPlaybookFixture();
  const picks = applyPlaybookFixture(bundle, FIX);

  it("a · Kel'el Ware — Starter replaced reb 10+ cites 29 Nov starter line", () => {
    const reb10 = legs(picks, "Kel'el Ware", "reb", 10)[0]!;
    expect(reb10.tags).toContain(STARTER_REPLACED_TAG);
    expect(playbookPlayFromLeg(reb10)).toBeNull();
    const why = `${reb10.reasonLine ?? ""} ${reb10.reasons?.map((r) => r.text).join(" ")}`;
    expect(why).toMatch(/steps in/i);
    expect(why).toMatch(/29 Nov.*31min.*13reb/i);
    const cj = legs(picks, "Cameron Johnson", "pts", 10)[0];
    if (cj) {
      expect(cj.tags).toContain(STARTER_REPLACED_TAG);
    }
  });

  it("b · Isaiah Hartenstein — P2 reb + Wagner opponent Why", () => {
    expect(taggedPlay(picks, "Isaiah Hartenstein", "reb", 10)).toBe("R2");
    const leg = legs(picks, "Isaiah Hartenstein", "reb", 10)[0]!;
    expect(leg.reasonLine ?? "").toMatch(/Wagner/i);
    expect(legRuleChipFromLeg(leg)).toMatch(/Playbook R2/);
  });

  it("c · Anthony Davis — P2 reb Champagnie frontcourt", () => {
    expect(taggedPlay(picks, "Anthony Davis", "reb", 5)).toBe("R2");
    expect(legs(picks, "Anthony Davis", "reb", 5)[0]!.reasonLine).toMatch(/Champagnie/i);
  });

  it("d · Walker Kessler — R7 opponent size (Sengun); reb clash", () => {
    const k = legs(picks, "Walker Kessler", "reb", 10)[0]!;
    const s = legs(picks, "Alperen Sengun", "reb", 7)[0]!;
    expect(k.negativeRuleExcluded).toBe(true);
    expect(k.tags).toContain("Opponent size");
    expect(k.reasons?.some((r) => /opponent still has size/i.test(r.text))).not.toBe(true);
    expect(legsClash(k, s)).toBe(true);
    expect(playbookPlayFromLeg(k)).toBeNull();
  });

  it("e · Derik Queen — P1 pts Murphy out", () => {
    expect(taggedPlay(picks, "Derik Queen", "pts", 10)).toBe("R3");
    expect(legs(picks, "Derik Queen", "pts", 10)[0]!.reasonLine).toMatch(/Murphy/i);
  });

  it("f · Trae Young — narrative coaching note only (no playbook)", () => {
    const trae = legs(picks, "Trae Young", "pts", 10)[0]!;
    expect(playbookPlayFromLeg(trae)).toBeNull();
    expect(trae.reasons?.some((r) => /coaching change/i.test(r.text))).toBe(true);
    expect(trae.tags.some((t) => t.startsWith("playbook:"))).toBe(false);
  });

  it("g · Sion James R4 (Schroder out) + Jeremiah Fears R2 Missi", () => {
    expect(taggedPlay(picks, "Sion James", "ast", 3)).toBe("R4");
    expect(legs(picks, "Sion James", "ast", 3)[0]!.reasonLine).toMatch(/Schroder|create via/i);
    expect(taggedPlay(picks, "Jeremiah Fears", "reb", 3)).toBe("R2");
    expect(legs(picks, "Jeremiah Fears", "reb", 3)[0]!.reasonLine).toMatch(/Missi|Murphy|rebounds to/i);
  });

  it("h · Spurs — Wembanyama out creates P1/P2 situations on SAS", () => {
    const sas = picks.filter((p) => p.team === "San Antonio Spurs");
    const tagged = sas.filter((l) => playbookPlayFromLeg(l));
    expect(tagged.length).toBeGreaterThan(0);
    expect(
      tagged.some((l) => /out →|frontcourt|rebounds to|create via|shot to teammates/i.test(l.reasonLine ?? ""))
    ).toBe(true);
  });

  it("i · Nuggets — DET @ DEN game legs clash-resolve for dual pts", () => {
    const denGame = bundle.slate.find((g) => /Denver Nuggets/i.test(`${g.homeTeam} ${g.awayTeam}`));
    expect(denGame).toBeTruthy();
    const pool = picks.filter((p) => p.gameId === denGame!.id && p.market === "pts" && p.line >= 15);
    if (pool.length < 2) return;
    const subset = pickMultiLegSubsetResolved(pool, 2, 3, 1.3);
    if (subset) expect(multiHasClash(subset)).toBe(false);
  });

  it("j · Tyler Herro — R13 bookie disagreement without blanket opponent size", () => {
    const leg = legs(picks, "Tyler Herro", "reb", 3)[0]!;
    expect(playbookPlayFromLeg(leg)).toBeNull();
    expect(leg.tags).toContain("Bookie disagreement");
    expect(leg.tags).not.toContain("Opponent size");
    expect(legRuleChipFromLeg(leg)).toMatch(/Bookie disagreement/);
    expect(leg.negativeRuleExcluded).not.toBe(true);
    expect(leg.reasons?.some((r) => /opponent still has size/i.test(r.text))).not.toBe(true);
  });

  it("k · OKC SGM — Best SGM legs no clash", () => {
    const multis = JSON.parse(fs.readFileSync(path.join(FIX, "multis.json"), "utf8")) as {
      bets: { type: string; legs: string[] }[];
    };
    const sgm = multis.bets.find((b) => b.type === "boostSgm");
    expect(sgm).toBeTruthy();
    const sgmLegs = sgm!.legs.map((id) => picks.find((p) => p.id === id)).filter(Boolean) as PickLeg[];
    expect(sgmLegs.length).toBe(2);
    expect(multiHasClash(sgmLegs)).toBe(false);
  });

  it("model probabilities monotonic per player market on fixture", () => {
    expect(probabilityLadderViolations(picks)).toEqual([]);
  });
});

describe("playbook fixture pass earlier slates (l)", () => {
  it("l · Dosunmu / Sabonis — different games; same-team pts clash on Bulls feed", () => {
    const picks = JSON.parse(
      fs.readFileSync(path.join(import.meta.dirname, "fixtures/2026-11-26/picks.json"), "utf8")
    ) as PickLeg[];
    const dos = picks.find((p) => p.playerName === "Ayo Dosunmu" && p.market === "pts");
    const sab = picks.find((p) => p.playerName === "Domantas Sabonis" && p.market === "pts");
    expect(dos && sab).toBeTruthy();
    expect(dos!.gameId).not.toBe(sab!.gameId);
    const mate = picks.find(
      (p) =>
        p.gameId === dos!.gameId &&
        p.team === dos!.team &&
        p.market === "pts" &&
        p.playerId !== dos!.playerId
    );
    if (mate) expect(legsClash(dos!, mate)).toBe(true);
  });

  it("l · Cedric Coward — value legs present on 11-30 slice", () => {
    const sub = path.join(FIX, "coward-2026-11-30");
    if (!fs.existsSync(path.join(sub, "picks.json"))) {
      throw new Error("missing tests/fixtures/playbook-2026-12-01/coward-2026-11-30/picks.json");
    }
    const picks = JSON.parse(fs.readFileSync(path.join(sub, "picks.json"), "utf8")) as PickLeg[];
    expect(picks.some((p) => /Coward/i.test(p.playerName))).toBe(true);
  });

  it("l · Dyson Daniels — 3rd-rebounder pecking on 10+ reb", () => {
    const picks = applyPlaybookFixture(loadPlaybookFixture(), FIX);
    const daniels10 = picks.find(
      (p) => p.playerName === "Dyson Daniels" && p.market === "reb" && p.line === 10
    );
    const ctx = buildAngleFirstContext({
      picks,
      logsByPlayer: loadPlaybookFixture().logsByPlayer,
    });
  if (daniels10) {
      const v = peckingVerdictForLeg(daniels10, ctx);
      expect(v.blocked).toBe(true);
      expect(v.label).toMatch(/3rd rebounder/i);
    }
    const anyDaniels = picks.filter((p) => p.playerName === "Dyson Daniels" && p.market === "reb");
    for (const leg of anyDaniels.filter((p) => p.line >= 10)) {
      expect(leg.negativeRuleExcluded === true || leg.probability < 0.25).toBe(true);
      expect(leg.reasons?.some((r) => /pecking order|discounted/i.test(r.text))).not.toBe(true);
    }
  });

  it("l · Nurkic — R6 ramp context; not in main 12-01 picks feed", () => {
    const picks = applyPlaybookFixture(loadPlaybookFixture(), FIX);
    expect(picks.some((p) => /Nurkic|Nurkić/i.test(p.playerName))).toBe(false);
    const seedPath = path.join(import.meta.dirname, "..", "config/missed-angles-seed.json");
    expect(fs.existsSync(seedPath)).toBe(true);
    const seed = JSON.parse(fs.readFileSync(seedPath, "utf8")) as { entries: { playerName: string; angles: string[] }[] };
    const nurk = seed.entries.find((e) => /Nurkic/i.test(e.playerName));
    expect(nurk?.angles).toContain("return-ramp");
  });
});