import { describe, expect, it } from "vitest";
import {
  applyCurrentGraderToGradedLeg,
  reapplyCurrentGraderToSlice,
} from "../lib/grader-reapply";
import { GRADER_VERSION } from "../lib/grader-version";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data";
import type { GradedProjectionLeg } from "../lib/graded-leg";
import type { ResultsSlice } from "../lib/results-types";
import type { OfficialCardFile } from "../lib/official-card-time";

describe("grader reapply", () => {
  it("voids untrusted q1 graded legs", () => {
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return;
    const leg: GradedProjectionLeg = {
      id: "1-q1pts-5",
      slateDate: "2026-12-11",
      playerId: "p",
      playerName: "P",
      gameId: "g",
      market: "q1pts",
      line: 5,
      result: "lost",
      actualValue: 0,
      probability: 0.55,
      fairPrice: 1.7,
      bestPrice: 1.74,
      tags: [],
    };
    const next = applyCurrentGraderToGradedLeg(leg);
    expect(next.result).toBe("void");
    expect(next.actualValue).toBeNull();
  });

  it("rebuilds slice picksTab and stamps graderVersion", () => {
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return;
    const slice: ResultsSlice = {
      updatedAt: "2026-12-11T00:00:00.000Z",
      official: {
        record: { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null, bets: 0 },
        byBetType: {},
        last14d: [],
        bets: [],
        legs: [],
      },
      valueLegs: {
        record: {
          won: 0,
          lost: 0,
          void: 0,
          staked: 0,
          profit: 0,
          roi: null,
          legs: 0,
          hitRate: null,
          avgPrice: null,
          beatMarket: null,
        },
        byMarket: {},
        byEdgeBand: {},
        byAngle: {},
        byPriceBand: {},
        legs: [],
      },
      model: {
        calibration: [],
        brierLive: null,
        brierShadow: null,
        tagHitRates: {},
      },
      gradedLegs: [
        {
          id: "1-q1pts-5",
          slateDate: "2026-12-11",
          playerId: "p",
          playerName: "P",
          gameId: "g",
          market: "q1pts",
          line: 5,
          result: "lost",
          actualValue: 0,
          probability: 0.55,
          fairPrice: 1.7,
          bestPrice: 1.74,
          tags: [],
        },
      ],
      picksTab: {
        record: {
          won: 0,
          lost: 1,
          void: 0,
          staked: 1,
          profit: -1,
          roi: -1,
          legs: 1,
          hitRate: 0,
          avgPrice: 1.74,
          beatClosePct: null,
          avgLegClv: null,
        },
        byAngleKind: {},
        byMarket: {},
        byPriceBand: {},
        byRung: {},
        legs: [
          {
            id: "1-q1pts-5",
            slateDate: "2026-12-11",
            playerName: "P",
            market: "q1pts",
            line: 5,
            result: "lost",
            price: 1.74,
            bookie: "SportsBet",
            rung: "lowest",
            angle: "Other",
          },
        ],
      },
    };

    const card: OfficialCardFile = {
      lockedAt: "2026-12-11T00:00:00.000Z",
      slateDate: "2026-12-11",
      bookie: "SportsBet",
      multis: [],
      notBuilt: [
        { type: "booster", label: "Booster", reason: "gate" },
      ],
      legSnapshots: {},
      picksTabLegs: [
        {
          id: "1-q1pts-5",
          playerId: "p",
          playerName: "P",
          gameId: "g",
          market: "q1pts",
          line: 5,
          price: 1.74,
          bookie: "SportsBet",
          rung: "lowest",
          angle: "Other",
        },
      ],
      gamesSgms: {
        bets: [],
        notBuilt: [
          {
            gameId: "g",
            filter: "1.5–4",
            reason: "Only 1 leg",
            style: "value",
          },
        ],
        legSnapshots: {},
      },
    };

    const next = reapplyCurrentGraderToSlice(slice, card);
    expect(next.graderVersion).toBe(GRADER_VERSION);
    expect(next.gradedLegs[0]?.result).toBe("void");
    expect(next.picksTab?.legs[0]?.result).toBe("void");
    expect(next.picksTab?.record.lost).toBe(0);
    expect(next.picksTab?.record.void).toBe(1);
    expect(next.picksTab?.record.profit).toBe(0);
    expect(next.notBuiltBySlate?.[0]?.notBuilt[0]?.type).toBe("booster");
    expect(next.notBuiltBySlate?.[0]?.gamesSgmNotBuilt[0]?.style).toBe("value");
  });
});
