import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import type { HistoryLeg, InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import {
  buildSlateEvidence,
  writeSlateEvidenceFile,
  rebuildEvidenceSummary,
} from "../lib/evidence-nightly";

describe("evidence nightly", () => {
  it("appends per-slate evidence and summary", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ev-"));
    const dataRoot = path.join(root, "public/data");
  const slateDate = "2026-11-25";
    const slate: SlateGame[] = [
      {
        id: "g",
        homeTeam: "A",
        awayTeam: "B",
        homeTeamId: "1",
        awayTeamId: "2",
        startTime: `${slateDate}T23:00:00.000Z`,
        status: "final",
      },
    ];
    const picks: PickLeg[] = [
      {
        id: "leg1",
        gameId: "g",
        team: "A",
        opponent: "B",
        playerId: "p1",
        playerName: "Player",
        market: "pts",
        line: 10,
        probability: 0.6,
        fairPrice: 1.7,
        bestPrice: 2.1,
        takeAt: 1.01,
        tags: [],
      },
    ];
    const historyLegs: HistoryLeg[] = [
      {
        id: "leg1",
        date: slateDate,
        probability: 0.6,
        playerId: "p1",
        market: "pts",
        line: 10,
        result: "hit",
      },
    ];
    const file = buildSlateEvidence({
      slateDate,
      picks,
      slate,
      injuries: [] as InjuryEntry[],
      historyLegs,
      dataRoot,
    });
    writeSlateEvidenceFile(dataRoot, file);
    const summary = rebuildEvidenceSummary(dataRoot);
    expect(summary.slateCount).toBe(1);
    expect(summary.slates).toContain(slateDate);
    expect(fs.existsSync(path.join(dataRoot, "evidence", `${slateDate}.json`))).toBe(true);
    expect(fs.existsSync(path.join(dataRoot, "evidence", "summary.json"))).toBe(true);
  });
});