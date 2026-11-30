import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { appendHistoricalOddsArchivePayload } from "../lib/odds-archive";
import {
  archiveToRegionalParts,
  buildOddsMapFromDateArchives,
  gameIdsFromArchives,
} from "../lib/history-odds-from-archive";
import { historyOddsExists, readHistoryOddsMap } from "../lib/history-odds-map";
import { buildHistoryOddsForDate } from "../lib/history-build-run";

describe("archive → history odds map", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hist-arch-"));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("parses regional archive payloads into allOddsMap-shaped quotes", () => {
    const payload = {
      pulledAt: "2026-11-12T00:00:00.000Z",
      eventId: "ev1",
      gameId: "401909300",
      regions: {
        au: {
          bookmakers: [
            {
              title: "Sportsbet",
              markets: [
                {
                  key: "player_points",
                  outcomes: [
                    { name: "Over", description: "Test Player", price: 1.85, point: 20.5 },
                  ],
                },
              ],
            },
          ],
        },
      },
    };
    expect(archiveToRegionalParts(payload).map((p) => p.region)).toEqual(["au"]);
    appendHistoricalOddsArchivePayload(tmp, "2026-11-12", "ev1", payload);
    const map = buildOddsMapFromDateArchives(tmp, "2026-11-12");
    expect(map.size).toBeGreaterThan(0);
    expect(gameIdsFromArchives(tmp, "2026-11-12")).toEqual(new Set(["401909300"]));
    const out = buildHistoryOddsForDate(tmp, "2026-11-12", { force: true });
    expect(out.wroteOdds).toBe(true);
    expect(historyOddsExists(tmp, "2026-11-12")).toBe(true);
    const read = readHistoryOddsMap(tmp, "2026-11-12");
    expect(read?.size).toBeGreaterThan(0);
  });
});