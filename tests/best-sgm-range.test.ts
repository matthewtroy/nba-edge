import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { pickBestSgmFromTab } from "../lib/best-sgm-picker";
import { buildMultis } from "../lib/multis";
import { gateAllMultis } from "../lib/multi-gate";
import type { PickLeg, SlateGame } from "../lib/types";

const FIXTURE_DIR = path.join(process.cwd(), "tests/fixtures/best-sgm-nov30");

function loadNov30Fixture(): { slate: SlateGame[]; picks: PickLeg[] } {
  const slate = JSON.parse(
    fs.readFileSync(path.join(FIXTURE_DIR, "slate.json"), "utf8")
  ) as SlateGame[];
  const picks = JSON.parse(
    fs.readFileSync(path.join(FIXTURE_DIR, "picks.json"), "utf8")
  ) as PickLeg[];
  return { slate, picks };
}

describe("Best SGM home range picker", () => {
  it("30 Nov: default Best unchanged in buildMultis", () => {
    const { slate, picks } = loadNov30Fixture();
    const official = pickBestSgmFromTab(slate, picks, 0.08, picks);
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const boost = bets.find((m) => m.type === "boostSgm")!;
    expect(boost.legs).toEqual(official!.card.legs.map((l) => l.id));
    // Same-game Best Multi gets the configurable SGM haircut (default 0.87).
    expect(boost.bestBookieTotal).toBeCloseTo(3.64 * 0.87, 2);
    expect(boost.summary).toMatch(/includes SGM/i);
  });

  it("$4–8 band re-picks from tab candidates", () => {
    const { slate, picks } = loadNov30Fixture();
    const mid = pickBestSgmFromTab(slate, picks, 0.08, picks, {
      oddsMin: 4,
      oddsMax: 8,
      minLegs: 2,
    });
    expect(mid).not.toBeNull();
    expect(mid!.card.bestTotal).toBeGreaterThanOrEqual(4);
    expect(mid!.card.bestTotal).toBeLessThanOrEqual(8 + 1e-9);
  });

  it("$7–15 requires at least 3 legs", () => {
    const { slate, picks } = loadNov30Fixture();
    const high = pickBestSgmFromTab(slate, picks, 0.08, picks, {
      oddsMin: 7,
      oddsMax: 15,
      minLegs: 3,
    });
    if (high) expect(high.card.legs.length).toBeGreaterThanOrEqual(3);
    const shortBand = pickBestSgmFromTab(
      slate.slice(0, 1),
      picks.filter((p) => p.gameId === slate[0]!.id),
      0.08,
      picks,
      { oddsMin: 7, oddsMax: 15, minLegs: 3 }
    );
    if (shortBand) expect(shortBand.card.legs.length).toBeGreaterThanOrEqual(3);
  });

  it("official boostSgm still passes gates", () => {
    const { slate, picks } = loadNov30Fixture();
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const gated = gateAllMultis(bets, picksById, picks);
    expect(gated.multis.some((m) => m.type === "boostSgm")).toBe(true);
  });
});