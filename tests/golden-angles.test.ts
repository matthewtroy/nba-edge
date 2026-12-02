import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { playbookPlayFromLeg } from "../lib/playbook/apply";
import { computeLegStrength } from "../lib/leg-strength";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import {
  setAbsenceAngleEngineOverride,
  absenceAngleEngineEnabled,
} from "../lib/absence-angle-config";
import { applyTeamAbsenceProjection } from "../lib/absence-angle-engine";
import { projectBaseline, perMinuteRates } from "../lib/baseline";
import { rawModelProbability } from "../lib/model-prob-from-stats";
import type { InjuryEntry, PlayerProfile } from "../lib/types";

const ROOT = path.join(import.meta.dirname, "..");
const FIX_1203 = path.join(ROOT, "tests/fixtures/golden-angles-2026-12-03");
const FIX_1202 = path.join(ROOT, "tests/fixtures/playbook-2026-12-02");
const FIX_1201 = path.join(ROOT, "tests/fixtures/playbook-2026-12-01");

setAbsenceAngleEngineOverride(true);

function legTag(picks: ReturnType<typeof applyPlaybookFixture>, name: string, market: string, line: number) {
  return picks.find((p) => p.playerName === name && p.market === market && p.line === line);
}

describe("golden absence angle engine", () => {
  beforeAll(() => setAbsenceAngleEngineOverride(true));
  afterAll(() => setAbsenceAngleEngineOverride(null));

  it("engine flag on in tests", () => {
    expect(absenceAngleEngineEnabled()).toBe(true);
  });

  describe("2026-12-03", () => {
    const bundle = loadPlaybookFixture(FIX_1203, "2026-12-03");
    const picks = applyPlaybookFixture(bundle, FIX_1203);
    const ctx = buildAngleFirstContext({
      picks,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });

    it("tags Ware reb10+ with R2", () => {
      const leg = legTag(picks, "Kel'el Ware", "reb", 10);
      expect(leg).toBeTruthy();
      expect(playbookPlayFromLeg(leg!)).toBe("R2");
    });

    it("tags McCain pts15+", () => {
      const leg = legTag(picks, "Jared McCain", "pts", 15);
      expect(leg).toBeTruthy();
      const play = playbookPlayFromLeg(leg!);
      expect(play === "R1" || play === "R2" || play === "R3" || play === "R4").toBe(true);
    });

    it("tags Black pts15+", () => {
      const leg = legTag(picks, "Anthony Black", "pts", 15);
      expect(leg).toBeTruthy();
      const play = playbookPlayFromLeg(leg!);
      expect(play === "R1" || play === "R2" || play === "R3" || play === "R4").toBe(true);
    });

    it("tagged legs reach high end of 0–100 strength scale", () => {
      const tagged = picks.filter((p) => playbookPlayFromLeg(p));
      let maxS = 0;
      for (const leg of tagged) {
        const s = computeLegStrength({
          leg,
          injuries: bundle.injuries,
          logsByPlayer: bundle.logsByPlayer,
          ctx,
          slate: bundle.slate,
          slateDate: "2026-12-03",
        }).score;
        maxS = Math.max(maxS, s);
      }
      expect(maxS).toBeGreaterThanOrEqual(55);
    });

    it("Ware reb10+ strength above Burries reb5+", () => {
      const ware = legTag(picks, "Kel'el Ware", "reb", 10)!;
      const bur = legTag(picks, "Brayden Burries", "reb", 5);
      const sw = computeLegStrength({
        leg: ware,
        injuries: bundle.injuries,
        logsByPlayer: bundle.logsByPlayer,
        ctx,
        slate: bundle.slate,
        slateDate: "2026-12-03",
      }).score;
      if (bur) {
        const sb = computeLegStrength({
          leg: bur,
          injuries: bundle.injuries,
          logsByPlayer: bundle.logsByPlayer,
          ctx,
          slate: bundle.slate,
          slateDate: "2026-12-03",
        }).score;
        expect(sw).toBeGreaterThanOrEqual(sb);
      } else {
        expect(sw).toBeGreaterThan(20);
      }
    });

    it("Ware projection minutes ~27-31 and reb10+ model 40-55%", () => {
      const profiles: PlayerProfile[] = [
        {
          id: "5105623",
          name: "Kel'el Ware",
          teamId: "15",
          teamName: "Milwaukee Bucks",
          position: "C",
          age: 21,
          headshotUrl: "",
          seasonAvgMinutes: 20,
          gameLogs: bundle.logsByPlayer.get("5105623") ?? [],
        },
        {
          id: "3133628",
          name: "Myles Turner",
          teamId: "15",
          teamName: "Milwaukee Bucks",
          position: "C",
          age: 28,
          headshotUrl: "",
          seasonAvgMinutes: 30,
          gameLogs: bundle.logsByPlayer.get("3133628") ?? [],
        },
      ];
      const rates = new Map([
        ["5105623", perMinuteRates(profiles[0]!.gameLogs)!],
        ["3133628", perMinuteRates(profiles[1]!.gameLogs)!],
      ]);
      const adj = new Map([
        ["5105623", projectBaseline(rates.get("5105623")!, 22)],
        ["3133628", projectBaseline(rates.get("3133628")!, 30)],
      ]);
      const injuries = bundle.injuries.filter((i) => i.playerName === "Myles Turner") as InjuryEntry[];
      applyTeamAbsenceProjection({
        players: profiles,
        injuries,
        gameLogsByPlayer: bundle.logsByPlayer,
        adjusted: adj,
        rates,
        reasons: new Map(),
        slateDate: "2026-12-03",
      });
      const w = adj.get("5105623")!;
      expect(w.minutes).toBeGreaterThanOrEqual(27);
      expect(w.minutes).toBeLessThanOrEqual(32);
      const rebP = rawModelProbability("reb", 10, w, profiles[0]!.gameLogs);
      expect(rebP).toBeGreaterThan(0.39);
      expect(rebP).toBeLessThan(0.56);
    });
  });

  describe("2026-12-02 Dosunmu pts20+", () => {
    const bundle = loadPlaybookFixture(FIX_1202, "2026-12-02");
    const picks = applyPlaybookFixture(bundle, FIX_1202);
    it("tags Dosunmu pts20+", () => {
      const leg = legTag(picks, "Ayo Dosunmu", "pts", 20);
      expect(leg).toBeTruthy();
      const play = playbookPlayFromLeg(leg!);
      expect(play === "R1" || play === "R2" || play === "R3" || play === "R4").toBe(true);
    });
  });

  describe("2026-12-01 Ware reb", () => {
    const bundle = loadPlaybookFixture(FIX_1201, "2026-12-01");
    const picks = applyPlaybookFixture(bundle, FIX_1201);
    it("tags Ware reb leg", () => {
      const leg = picks.find((p) => p.playerName === "Kel'el Ware" && p.market === "reb");
      expect(leg).toBeTruthy();
      expect(playbookPlayFromLeg(leg!)).toBe("R2");
    });
  });
});