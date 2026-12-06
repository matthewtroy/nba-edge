import path from "path";
import { describe, expect, it } from "vitest";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { playbookPlayFromLeg } from "../lib/playbook/apply";
import { buildDataIndex } from "../lib/data-index";
import { capPublishAtBeforeFirstTip, publishAtForNextSlate } from "../lib/index-schedule";
import { shouldShowSlateBuildingScreen } from "../lib/slate-building-mode";
import {
  isRotationRelevantForAbsenceAngle,
  passesAbsenceRotationGate,
} from "../lib/starter-eligibility";
import type { PlayerGameLog } from "../lib/types";
import { computeLegStrength } from "../lib/leg-strength";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import {
  setAbsenceAngleEngineOverride,
  absenceAngleEngineEnabled,
} from "../lib/absence-angle-config";
import { writeOfficialCard } from "../lib/official-card";
import fs from "fs";
import os from "os";

const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/golden-angles-2026-12-03");
const SLATE = "2026-12-03";

setAbsenceAngleEngineOverride(true);

describe("3 Dec live card — pipeline proof", () => {
  const bundle = loadPlaybookFixture(FIX, SLATE);
  const picks = applyPlaybookFixture(bundle, FIX);
  const ctx = buildAngleFirstContext({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });

  it("engine on", () => {
    expect(absenceAngleEngineEnabled()).toBe(true);
  });

  it("nextPublishAt for 3 Dec slate is eve 08:00Z and before first tip", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    const firstTip = "2026-12-03T00:00:00.000Z";
    const raw = publishAtForNextSlate(SLATE, now);
    const capped = capPublishAtBeforeFirstTip(raw, firstTip, SLATE);
    expect(capped).toBe("2026-12-02T08:00:00.000Z");
    expect(new Date(capped).getTime()).toBeLessThan(new Date(firstTip).getTime());
    const index = buildDataIndex(
      [
        {
          date: "2026-12-02",
          status: "draft",
          statusLabel: "Draft",
          gameCount: 0,
          legCount: 0,
          multiCount: 0,
          lastUpdated: now.toISOString(),
        },
        {
          date: SLATE,
          status: "draft",
          statusLabel: "Draft",
          gameCount: 9,
          legCount: picks.length,
          multiCount: 0,
          lastUpdated: now.toISOString(),
          firstTipIso: firstTip,
        },
      ],
      now
    );
    expect(index.nextPublishAt).toBe("2026-12-02T08:00:00.000Z");
    expect(index.nextSlateDate).toBe(SLATE);
  });

  it("Picks tab: no building placeholder when model picks exist on forward slate", () => {
    const index = buildDataIndex(
      [
        {
          date: SLATE,
          status: "draft",
          statusLabel: "Draft",
          gameCount: 9,
          legCount: picks.length,
          multiCount: 0,
          lastUpdated: new Date().toISOString(),
          firstTipIso: "2026-12-03T00:00:00.000Z",
        },
      ],
      new Date("2026-12-02T05:00:00.000Z")
    );
    expect(
      shouldShowSlateBuildingScreen({
        index,
        slateDate: SLATE,
        todayDate: "2026-12-02",
        slateEmpty: false,
        officialCard: null,
        officialInUse: false,
      })
    ).toBe(false);
  });

  it("drops fringe rotation from absence tagging (Castleton pattern)", () => {
    const fringe: PlayerGameLog[] = [
      { gameId: "1", date: "2026-12-01", minutes: 6, pts: 2, reb: 1, ast: 0, threes: 0 },
      { gameId: "2", date: "2026-11-28", minutes: 8, pts: 4, reb: 2, ast: 0, threes: 0 },
      { gameId: "3", date: "2026-11-25", minutes: 5, pts: 0, reb: 1, ast: 0, threes: 0 },
    ];
    expect(isRotationRelevantForAbsenceAngle(fringe)).toBe(false);
    expect(passesAbsenceRotationGate(fringe)).toBe(false);
    const ware = picks.find((p) => p.playerName === "Kel'el Ware" && p.market === "reb" && p.line === 10);
    expect(ware).toBeTruthy();
    expect(playbookPlayFromLeg(ware!)).toBeNull();
  });

  it("Ware reb rungs share engine strength; pts20+ stars stay untagged", () => {
    const wareLegs = picks.filter((p) => p.playerName === "Kel'el Ware" && p.market === "reb");
    const strengths = wareLegs.map((leg) =>
      computeLegStrength({
        leg,
        injuries: bundle.injuries,
        logsByPlayer: bundle.logsByPlayer,
        ctx,
        slate: bundle.slate,
        slateDate: SLATE,
      }).score
    );
  const tagged = [...new Set(strengths.filter((s) => s > 0))];
    expect(tagged.length).toBeLessThanOrEqual(1);
    for (const name of ["Jayson Tatum", "Julius Randle", "Jamal Murray"]) {
      const star = picks.find((p) => p.playerName === name && p.market === "pts");
      if (star) expect(playbookPlayFromLeg(star)).toBeNull();
    }
  });

  it("step-14 official card shape via writeOfficialCard on fixture picks", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "3dec-card-"));
    const now = new Date("2026-12-02T08:00:00.000Z");
    const card = writeOfficialCard(dir, {
      now,
      slate: bundle.slate,
      picks: picks.slice(0, 12),
      multis: [],
      notBuilt: [],
      injuries: bundle.injuries,
      meta: {
        updatedAt: now.toISOString(),
        slateTipDate: SLATE,
      },
    });
    expect(card.slateDate).toBe(SLATE);
    expect(fs.existsSync(path.join(dir, "official-card.json"))).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});