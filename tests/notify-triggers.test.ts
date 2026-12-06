import { describe, expect, it } from "vitest";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { InjuryEntry, MultiBet, PickLeg } from "../lib/types";
import {
  buildCardAlertPushes,
  buildInjuryDowngradePushes,
  buildNewAnglePushes,
  buildOfficialCardPush,
  isInjuryDowngradeEvent,
  markNotifyDedup,
  notifyDedupSent,
  pushSubscriptionStale,
} from "../lib/notify-triggers";
import { NOTIFY_TYPES } from "../lib/notify-events";

function inj(partial: Partial<InjuryEntry> & Pick<InjuryEntry, "playerId" | "playerName">): InjuryEntry {
  return {
    teamId: "t1",
    teamName: "DET",
    gameId: "g1",
    status: "Out",
    source: "test",
    updatedAt: new Date().toISOString(),
    ...partial,
  };
}

describe("notify-triggers", () => {
  it("detects injury downgrade patterns", () => {
    expect(isInjuryDowngradeEvent(undefined, "Questionable")).toBe(true);
    expect(isInjuryDowngradeEvent("Probable", "Out")).toBe(false);
    expect(isInjuryDowngradeEvent("Questionable", "Out")).toBe(true);
    expect(isInjuryDowngradeEvent("Out", "Out")).toBe(false);
  });

  it("builds injury downgrade push with beneficiaries once", () => {
    const current = [
      inj({
        playerId: "cade",
        playerName: "Cade Cunningham",
        status: "Out",
        teammateEffects: [
          { playerId: "jen", playerName: "Jalen Jenkins", stat: "pts", delta: 6 },
          { playerId: "jen", playerName: "Jalen Jenkins", stat: "ast", delta: 2 },
        ],
      }),
    ];
    const picks: PickLeg[] = [
      {
        id: "leg-jen",
        playerId: "jen",
        playerName: "Jalen Jenkins",
        team: "DET",
        opponent: "BOS",
        gameId: "g1",
        market: "pts",
        line: 20,
        headshotUrl: "",
        probability: 0.4,
        fairPrice: 2,
        takeAt: 2.4,
        bestPrice: 2.4,
        bestBookie: "Sportsbet",
        reasons: [],
        withoutSampleGames: 6,
      },
    ];
    const logs = new Map([
      [
        "cade",
        Array.from({ length: 10 }, (_, i) => ({
          gameId: `g${i}`,
          date: `2026-11-${String(i + 1).padStart(2, "0")}`,
          teamId: "t1",
          minutes: 32,
          pts: 20,
          reb: 5,
          ast: 5,
          threes: 1,
        })),
      ],
    ]);
    const pushes = buildInjuryDowngradePushes({
      slateDate: "2026-12-08",
      priorByPlayer: {},
      current,
      picks,
      logsByPlayer: logs,
    });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.typeId).toBe(NOTIFY_TYPES.INJURY_DOWNGRADE);
    expect(pushes[0]!.body).toContain("Cunningham OUT");
    expect(pushes[0]!.body).toContain("Jenkins");
    expect(pushes[0]!.body).toContain("Sportsbet");
    expect(pushes[0]!.dedupKey).toBe("inj-down-2026-12-08-cade-Out");
  });

  it("builds new angle push for qualifying priced leg", () => {
    const leg: PickLeg = {
      id: "hyland-20",
      playerId: "h1",
      playerName: "Buddy Hyland",
      team: "MIA",
      opponent: "NYK",
      gameId: "g2",
      market: "pts",
      line: 20,
      headshotUrl: "",
      probability: 0.35,
      fairPrice: 2.5,
      takeAt: 3.25,
      bestPrice: 3.25,
      bestBookie: "Ladbrokes",
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`, "absence-freshness:ESTABLISHED"],
      reasons: [
        {
          text: "With Ball out, Hyland averages 19.8 pts and 25 min over 4 games (season 9.7)",
        },
      ],
      withoutSampleGames: 4,
    };
    const injuries = [inj({ playerId: "ball", playerName: "Lonzo Ball", status: "Out", teamName: "MIA" })];
    const { pushes, newSeen } = buildNewAnglePushes({
      slateDate: "2026-12-08",
      picks: [leg],
      injuries,
      seenLegIds: new Set(),
    });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.body).toMatch(/New angle: Hyland 20\+ pts \$3\.25 Ladbrokes/);
    expect(pushes[0]!.body).toContain("Ball out");
    expect(newSeen).toEqual(["hyland-20"]);
    const again = buildNewAnglePushes({
      slateDate: "2026-12-08",
      picks: [leg],
      injuries,
      seenLegIds: new Set(["hyland-20"]),
    });
    expect(again.pushes).toHaveLength(0);
  });

  it("builds card alert for teammate upgrade on published leg", () => {
    const leg: PickLeg = {
      id: "avdija-reb",
      playerId: "av",
      playerName: "Deni Avdija",
      team: "POR",
      opponent: "LAL",
      gameId: "g3",
      market: "reb",
      line: 7,
      headshotUrl: "",
      probability: 0.5,
      fairPrice: 1.9,
      takeAt: 2,
      reasons: [{ text: "Holiday out — extra boards" }],
    };
    const locked = [inj({ playerId: "hol", playerName: "Jrue Holiday", status: "Out", teamName: "POR" })];
    const current = [inj({ playerId: "hol", playerName: "Jrue Holiday", status: "Probable", teamName: "POR" })];
    const pushes = buildCardAlertPushes({
      slateDate: "2026-12-08",
      locked,
      current,
      cardLegs: [leg],
    });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.body).toBe(
      "Card alert: Avdija 7+ reb — Holiday upgraded to Probable"
    );
    expect(pushes[0]!.typeId).toBe(NOTIFY_TYPES.CARD_ALERT);
  });

  it("builds official card push once per slate dedup key", () => {
    const multis: MultiBet[] = [
      {
        type: "mainPlay",
        legs: ["a"],
        bestBookieTotal: 9.75,
        combinedFairPrice: 8,
        label: "Main Play",
      } as MultiBet,
    ];
    const push = buildOfficialCardPush({ slateDate: "2026-12-08", multis });
    expect(push?.body).toMatch(/card is live: Main Play \$9\.75/);
    expect(push?.dedupKey).toBe("official-card-2026-12-08");
  });

  it("dedup keys block repeat sends", () => {
    const state = { lastSent: {} as Record<string, Record<string, string>> };
    expect(notifyDedupSent(state, "u1", "inj-down-x")).toBe(false);
    markNotifyDedup(state, "u1", "inj-down-x", "t1");
    expect(notifyDedupSent(state, "u1", "inj-down-x")).toBe(true);
    expect(notifyDedupSent(state, "u2", "inj-down-x")).toBe(false);
  });

  it("flags stale push subscription status codes", () => {
    expect(pushSubscriptionStale(410)).toBe(true);
    expect(pushSubscriptionStale(404)).toBe(true);
    expect(pushSubscriptionStale(429)).toBe(false);
  });
});