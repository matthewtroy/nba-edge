import { describe, expect, it } from "vitest";
import { execSync } from "child_process";
import { buildMultis } from "../lib/multis";
import { pickBestSgmFromTab } from "../lib/best-sgm-picker";
import { buildGameSgmCard, isGameSgmCard } from "../lib/game-sgm-builder";
import { gameSgmRulesForFilter } from "../lib/games-sgm";
import { cardTierForLegs } from "../lib/card-tier";
import { gateAllMultis } from "../lib/multi-gate";
import type { PickLeg, SlateGame } from "../lib/types";

const GIT_SHOW_MAX = 64 * 1024 * 1024;

function loadNov30FromDataBranch(): { slate: SlateGame[]; picks: PickLeg[] } {
  const root = process.cwd();
  const slateRaw = execSync(
    `git show origin/data:public/data/2026-11-30/slate.json`,
    { cwd: root, encoding: "utf8", maxBuffer: GIT_SHOW_MAX }
  );
  const picksRaw = execSync(
    `git show origin/data:public/data/2026-11-30/picks.json`,
    { cwd: root, encoding: "utf8", maxBuffer: GIT_SHOW_MAX }
  );
  return {
    slate: JSON.parse(slateRaw) as SlateGame[],
    picks: JSON.parse(picksRaw) as PickLeg[],
  };
}

describe("Best SGM matches SGMs tab candidates", () => {
  it("Radiant NOP @ POR $3.64 beats Diamond $2.54 on 30 Nov slate", () => {
    const { slate, picks } = loadNov30FromDataBranch();
    const picked = pickBestSgmFromTab(slate, picks, 0.08, picks);
    expect(picked).not.toBeNull();
    const short = `${picked!.game.awayTeam.split(" ").pop()} @ ${picked!.game.homeTeam.split(" ").pop()}`;
    expect(short).toBe("Pelicans @ Blazers");
    expect(picked!.card.bestTotal).toBeCloseTo(3.64, 2);
    expect(cardTierForLegs(picked!.card.legs, picked!.card.bestBookie)).toBe("radiant");

    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const boost = bets.find((m) => m.type === "boostSgm");
    expect(boost).toBeDefined();
    expect(boost!.bestBookieTotal).toBeCloseTo(3.64, 2);
    expect(boost!.cardTier).toBe("radiant");
    expect(boost!.legs).toEqual(picked!.card.legs.map((l) => l.id));
  });

  it("gates still apply to tab-picked Best SGM", () => {
    const { slate, picks } = loadNov30FromDataBranch();
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const gated = gateAllMultis(bets, picksById, picks);
    const boost = gated.multis.find((m) => m.type === "boostSgm");
    expect(boost).toBeDefined();
    expect(gated.droppedReasons.size).toBe(0);
  });

  it("tab Value card legs match Home Best SGM at default 1.5–4 filter", () => {
    const { slate, picks } = loadNov30FromDataBranch();
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const boost = bets.find((m) => m.type === "boostSgm")!;
    const gameId = picks.find((p) => p.id === boost.legs[0])!.gameId;
    const game = slate.find((g) => g.id === gameId)!;
    const rules = gameSgmRulesForFilter(1.5, 4, false, "value");
    const card = buildGameSgmCard(game, picks, 1.5, 4, 0.08, picks, rules);
    expect(isGameSgmCard(card)).toBe(true);
    expect(card.legs.map((l) => l.id)).toEqual(boost.legs);
  });

  it("Main Play overlap with Best SGM is allowed", () => {
    const { slate, picks } = loadNov30FromDataBranch();
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const main = bets.find((m) => m.type === "mainPlay");
    const boost = bets.find((m) => m.type === "boostSgm");
    expect(main).toBeDefined();
    expect(boost).toBeDefined();
    const mainLegs = new Set(main!.legs);
    const shared = boost!.legs.filter((id) => mainLegs.has(id));
    expect(shared.length).toBeGreaterThanOrEqual(0);
  });
});