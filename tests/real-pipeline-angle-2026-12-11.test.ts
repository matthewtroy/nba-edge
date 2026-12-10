import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  evaluateAngleRotationGap,
  gamesMissingAngleTags,
} from "../lib/angle-coverage-alert";
import { runOfflineSlate } from "../lib/model-calibration-offline";
import { buildPitLogsMap, playbookLogsByPlayer } from "../lib/point-in-time-audit";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";

const DATE = "2026-12-11";
const DATA = path.join(import.meta.dirname, "..", "public", "data");

function loadRealBundle(): {
  cache: GameLogCacheFile;
  slate: SlateGame[];
  injuries: InjuryEntry[];
} {
  const cache = JSON.parse(
    fs.readFileSync(path.join(DATA, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;
  const slate = JSON.parse(
    fs.readFileSync(path.join(DATA, DATE, "slate.json"), "utf8")
  ) as SlateGame[];
  const injuries = JSON.parse(
    fs.readFileSync(path.join(DATA, DATE, "injuries.json"), "utf8")
  ) as InjuryEntry[];
  return { cache, slate, injuries };
}

describe("real cached 2026-12-11 pipeline angles", () => {
  const { cache, slate, injuries } = loadRealBundle();

  it("runModel tags R1–R4 and angle_rotation_gap is warning not publish-blocking error", () => {
    const { picks } = runOfflineSlate(DATE, cache, { injuries, dataRoot: DATA });
    const slateGameIds = new Set(slate.map((g) => g.id));
    const logsByPlayer = playbookLogsByPlayer({
      cache,
      slateDate: DATE,
      slateGameIds,
    });
    const missing = gamesMissingAngleTags({
      slate,
      picks,
      injuries,
      logsByPlayer,
    });
    const gap = evaluateAngleRotationGap({
      tipDate: DATE,
      slate,
      picks,
      injuries,
      logsByPlayer,
    });
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.length).toBeLessThan(12);
    expect(gap?.severity).toBe("warn");

    const r14 = picks.filter((p) =>
      (p.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))
    );
    expect(r14.length).toBeGreaterThan(50);
    const names = new Set(r14.map((p) => p.playerName));
    expect(names.has("Josh Hart")).toBe(true);
    expect(names.has("Joel Embiid")).toBe(true);
    expect(names.has("Isaiah Hartenstein")).toBe(true);
    const hartAst = r14.find((p) => p.playerName === "Josh Hart" && p.market === "ast");
    expect(hartAst?.tags?.some((t) => t === "playbook:R4")).toBe(true);
  }, 120_000);

  it("playbookLogsByPlayer includes rotation out absentees absent from priced stems", () => {
    const published = JSON.parse(
      fs.readFileSync(path.join(DATA, DATE, "picks.json"), "utf8")
    ) as PickLeg[];
    const slateGameIds = new Set(slate.map((g) => g.id));
    const anunobyId = "3934719";
    expect(published.some((p) => p.playerId === anunobyId)).toBe(false);
    const stemOnly = buildPitLogsMap(
      new Map(
        [...new Set(published.map((p) => p.playerId))].map((id) => [
          id,
          cache[id]?.logs ?? [],
        ])
      ),
      DATE,
      slateGameIds
    );
    const full = playbookLogsByPlayer({
      cache,
      slateDate: DATE,
      slateGameIds,
    });
    expect((full.get(anunobyId) ?? []).length).toBeGreaterThan(5);
    expect((stemOnly.get(anunobyId) ?? []).length).toBe(0);
  });
});