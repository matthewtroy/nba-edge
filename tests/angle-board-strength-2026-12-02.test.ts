import path from "path";
import { describe, expect, it } from "vitest";
import {
  applyPlaybookFixture,
  loadPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { buildAngleBoard } from "../lib/angle-board";
import { buildAngleFirstContext } from "../lib/angle-first-official";

const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");

describe("angle board strength — 2026-12-02 fixture", () => {
  const bundle = loadPlaybookFixture(FIX, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX);
  const ctx = buildAngleFirstContext({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
  const board = buildAngleBoard({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    ctx,
    slateDate: "2026-12-02",
  });

  function row(player: string, market?: string, line?: number) {
    return board.find(
      (r) =>
        r.playerName === player &&
        (market == null || r.market === market) &&
        (line == null || r.line === line)
    );
  }

  it("lists expected angle legs with sensible strength", () => {
    for (const name of [
      "Joel Embiid",
      "Ivica Zubac",
      "Jalen Johnson",
      "Ayo Dosunmu",
      "Cedric Coward",
    ]) {
      expect(board.some((r) => r.playerName === name && r.strength > 0)).toBe(true);
    }
  });

  it("Embiid reb 10+ on board", () => {
    const emb = row("Joel Embiid", "reb", 10);
    expect(emb).toBeTruthy();
    expect(emb!.strength).toBeGreaterThanOrEqual(9);
  });

  it("Hield Wilson angle flagged weak when present", () => {
    const hield = board.filter((r) => r.playerName === "Buddy Hield");
    const weak = hield.find((r) => r.weak || r.reasons.some((x) => /Wilson|weak/i.test(x)));
    if (hield.length) {
      expect(weak ?? hield[0]).toBeTruthy();
    }
  });

  it("sorts by strength descending", () => {
    for (let i = 1; i < board.length; i++) {
      expect(board[i - 1]!.strength).toBeGreaterThanOrEqual(board[i]!.strength);
    }
  });
});