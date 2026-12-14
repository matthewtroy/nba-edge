import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import {
  buildPicksViewerFiles,
  hydratePickLeg,
  overlayPlayerDetailOnLeg,
} from "../lib/picks-viewer-bundle";

const FIXTURE = path.join(process.cwd(), "tests/fixtures/2026-11-26/picks.json");

describe("picks viewer bundle", () => {
  it("round-trips list fields and overlays sheet detail", () => {
    const picks = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as PickLeg[];
    const leg = picks[0]!;
    const { index, players } = buildPicksViewerFiles([leg]);
    const row = index[0]!;
    expect(row.id).toBe(leg.id);
    expect(row.headshotUrl).toBe("");
    const hydrated = hydratePickLeg(row, players);
    expect(hydrated.playerName).toBe(leg.playerName);
    expect(hydrated.reasons.length).toBe(leg.reasons.length);
    const merged = overlayPlayerDetailOnLeg(hydrated, players);
    expect(merged.lastTenBoxScores?.length).toBe(leg.lastTenBoxScores?.length);
  });

  it("keeps index under 2MB on large slate fixture from data branch shape", () => {
    const picks = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as PickLeg[];
    const many = Array.from({ length: 40 }, (_, i) => ({
      ...picks[i % picks.length]!,
      id: `dup-${i}`,
    }));
    const { index } = buildPicksViewerFiles(many);
    expect(JSON.stringify(index).length).toBeLessThan(2_000_000);
  });
});