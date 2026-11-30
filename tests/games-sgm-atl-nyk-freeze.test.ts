import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg, SlateGame } from "../lib/types";
import type { FrozenGamesSgm } from "../lib/games-sgm-freeze";
import type { OfficialLegSnapshot } from "../lib/official-card-time";
import { picksByIdFromOfficialSnapshots } from "../lib/official-leg-snapshot";
import {
  gameSgmUseFrozenPublish,
  gameSgmViewerBlocks,
} from "../lib/games-sgm-viewer";
import { gameSgmAsMulti } from "../lib/games-sgm-ui";
import { legsMissingAtBookie } from "../lib/single-bookie";
import { legExactLinePriceAtBookie } from "../lib/best-line-bookie";
import { GAMES_SGM_PRESETS } from "../lib/games-sgm-presets";

const FX = path.join(process.cwd(), "tests/fixtures/games-sgm-atl-nyk-2026-11-30");

describe("ATL @ NYK Games SGM freeze after tip", () => {
  const slate = JSON.parse(
    fs.readFileSync(path.join(FX, "slate.json"), "utf8")
  ) as SlateGame[];
  const picks = JSON.parse(
    fs.readFileSync(path.join(FX, "picks.json"), "utf8")
  ) as PickLeg[];
  const frozenBet = JSON.parse(
    fs.readFileSync(path.join(FX, "frozen-high-prob.json"), "utf8")
  ) as FrozenGamesSgm["bets"][number];
  const legSnapshots = JSON.parse(
    fs.readFileSync(path.join(FX, "leg-snapshots.json"), "utf8")
  ) as Record<string, OfficialLegSnapshot>;

  const frozen = {
    bets: [frozenBet],
    notBuilt: [],
    legSnapshots,
  };
  const game = slate[0]!;
  const preset = GAMES_SGM_PRESETS.find((p) => p.label === "1.5–4")!;
  const picksById = picksByIdFromOfficialSnapshots(legSnapshots, picks);

  it("frozen high-prob publish: Daniels reb7+ast5 Neds $2.16", () => {
    expect(frozenBet).toMatchObject({
      bookie: "Neds",
      total: 2.16,
      style: "highProbability",
      legs: ["4869342-reb-7", "4869342-ast-5"],
    });
  });

  it("after final tip shows frozen publish, not live TABtouch overlay", () => {
    const afterTip = new Date("2026-11-30T14:00:00.000Z");
    expect(gameSgmUseFrozenPublish(game, afterTip, frozen)).toBe(true);
    const [block] = gameSgmViewerBlocks(
      slate,
      picks,
      [],
      picksById,
      preset,
      false,
      "highProbability",
      frozen,
      afterTip
    );
    expect(block.card?.bestBookie).toBe("Neds");
    expect(block.card?.bestTotal).toBeCloseTo(2.16, 2);
    const multi = gameSgmAsMulti(block.card!, game, picks, {
      lockBookie: true,
      exactLine: true,
    });
    expect(multi.bestBookie).toBe("Neds");
    expect(multi.bestBookieTotal).toBeCloseTo(2.16, 2);
    const legs = block.card!.legs;
    expect(legsMissingAtBookie(legs, "Neds", picks, { allowNearest: false })).toBe(0);
    for (const leg of legs) {
      expect(legExactLinePriceAtBookie(leg, "Neds")).not.toBeUndefined();
    }
  });

  it("before tip still rebuilds live", () => {
    const scheduled: SlateGame = {
      ...game,
      status: "scheduled",
      startTime: "2026-11-30T23:30:00.000Z",
    };
    const preTip = new Date("2026-11-30T08:00:00.000Z");
    expect(gameSgmUseFrozenPublish(scheduled, preTip, frozen)).toBe(false);
    const [block] = gameSgmViewerBlocks(
      [{ ...scheduled }],
      picks,
      [],
      picksById,
      preset,
      false,
      "highProbability",
      frozen,
      preTip
    );
    expect(block.card).toBeDefined();
    expect(block.card?.bestBookie).not.toBe(""); // live rebuild path
  });
});