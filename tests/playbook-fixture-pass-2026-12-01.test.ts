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

const FIX = playbookFixtureRoot();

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
  const picks = applyPlaybookFixture(bundle);

  it("a · Kel'el Ware — no playbook tag without Turner beneficiary", () => {
    const ware = legs(picks, "Kel'el Ware", "reb", 7);
    expect(ware.length).toBeGreaterThan(0);
    expect(playbookPlayFromLeg(ware[0]!)).toBeNull();
  });

  it("b · Isaiah Hartenstein — P2 reb + Wagner opponent Why", () => {
    expect(taggedPlay(picks, "Isaiah Hartenstein", "reb", 10)).toBe("P2");
    const leg = legs(picks, "Isaiah Hartenstein", "reb", 10)[0]!;
    expect(leg.reasonLine ?? "").toMatch(/Wagner/i);
    expect(legRuleChipFromLeg(leg)).toMatch(/Playbook P2/);
  });

  it("c · Anthony Davis — P2 reb Champagnie frontcourt", () => {
    expect(taggedPlay(picks, "Anthony Davis", "reb", 5)).toBe("P2");
    expect(legs(picks, "Anthony Davis", "reb", 5)[0]!.reasonLine).toMatch(/Champagnie/i);
  });

  it("d · Walker Kessler — could not reproduce playbook tag on this slate", () => {
    const k = legs(picks, "Walker Kessler");
    expect(k.length).toBeGreaterThan(0);
    expect(k.some((l) => playbookPlayFromLeg(l))).toBe(false);
  });

  it("e · Derik Queen — P1 pts Murphy out", () => {
    expect(taggedPlay(picks, "Derik Queen", "pts", 10)).toBe("P1");
    expect(legs(picks, "Derik Queen", "pts", 10)[0]!.reasonLine).toMatch(/Murphy/i);
  });

  it("f · Trae Young — no playbook tag on fixture feed", () => {
    expect(legs(picks, "Trae Young").some((l) => playbookPlayFromLeg(l))).toBe(false);
  });

  it("g · Jeremiah Fears — P2 reb Yves Missi (James family out N/A on feed)", () => {
    expect(taggedPlay(picks, "Jeremiah Fears", "reb", 3)).toBe("P2");
    expect(legs(picks, "Jeremiah Fears", "reb", 3)[0]!.reasonLine).toMatch(/Missi/i);
  });

  it("h · Spurs — Wembanyama out creates P1/P2 situations on SAS", () => {
    const sas = picks.filter((p) => p.team === "San Antonio Spurs");
    const tagged = sas.filter((l) => playbookPlayFromLeg(l));
    expect(tagged.length).toBeGreaterThan(0);
    expect(tagged.some((l) => /Wembanyama|frontcourt|shot to teammates/i.test(l.reasonLine ?? ""))).toBe(
      true
    );
  });

  it("i · Nuggets — DET @ DEN game legs clash-resolve for dual pts", () => {
    const denGame = bundle.slate.find((g) => /Denver Nuggets/i.test(`${g.homeTeam} ${g.awayTeam}`));
    expect(denGame).toBeTruthy();
    const pool = picks.filter((p) => p.gameId === denGame!.id && p.market === "pts" && p.line >= 15);
    if (pool.length < 2) return;
    const subset = pickMultiLegSubsetResolved(pool, 2, 3, 1.3);
    if (subset) expect(multiHasClash(subset)).toBe(false);
  });

  it("j · Tyler Herro (MIL) — P2 reb Turner out same game", () => {
    expect(taggedPlay(picks, "Tyler Herro", "reb", 3)).toBe("P2");
    expect(legs(picks, "Tyler Herro", "reb", 3)[0]!.reasonLine).toMatch(/Turner/i);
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
    if (!fs.existsSync(path.join(sub, "picks.json"))) return;
    const picks = JSON.parse(fs.readFileSync(path.join(sub, "picks.json"), "utf8")) as PickLeg[];
    expect(picks.some((p) => /Coward/i.test(p.playerName))).toBe(true);
  });

  it("l · Dyson Daniels — no 10+ reb leg (spot check behaviour)", () => {
    const picks = applyPlaybookFixture(loadPlaybookFixture());
    expect(picks.find((p) => p.playerName === "Dyson Daniels" && p.market === "reb" && p.line === 10)).toBeFalsy();
  });

  it("l · Nurkic — not in main 12-01 feed (missed-angle only)", () => {
    const picks = applyPlaybookFixture(loadPlaybookFixture());
    expect(picks.some((p) => /Nurkic|Nurkić/i.test(p.playerName))).toBe(false);
  });
});