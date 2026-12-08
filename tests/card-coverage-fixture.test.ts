import path from "path";
import { describe, expect, it } from "vitest";
import {
  loadPlaybookFixture,
  applyPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import { filterPlaybookPool } from "../lib/playbook/apply";
import { passesFormGuard } from "../lib/form-guard";
import { buildMultis } from "../lib/multis";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { formatBestVsYourBookieLine } from "../lib/best-line-bookie";
import { filterRenderableReasonTexts } from "../lib/reason-render-filter";
import { legRowReasonLines } from "../lib/leg-row-reasons";
import fs from "fs";

const FIX = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-02");

describe("fixture card coverage — 2026-12-02", () => {
  const bundle = loadPlaybookFixture(FIX, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX);
  const pool = filterPlaybookPool(picks.filter(passesFormGuard));
  const ctx = buildAngleFirstContext({
    picks: pool,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
  const built = buildMultis(
    pool,
    bundle.slate.length,
    300,
    0.08,
    [],
    bundle.logsByPlayer,
    bundle.slate,
    ctx
  );

  it("builds Main Play or documents rung-gated pool", () => {
    const main = built.bets.find((m) => m.type === "mainPlay");
    const reason = built.notBuilt.find((n) => n.type === "mainPlay")?.reason ?? "";
    if (main) {
      expect(main.legs.length).toBeGreaterThanOrEqual(3);
    } else {
      expect(reason).toMatch(/Main Play not built/i);
    }
  });

  it("builds Longshot from $2–$5 angle legs when possible", () => {
    const long = built.bets.find((m) => m.type === "longshot");
    const reason = built.notBuilt.find((n) => n.type === "longshot")?.reason ?? "";
  if (long) {
      expect(long.legs.length).toBeGreaterThanOrEqual(2);
    } else {
      expect(reason).toMatch(/\$2–\$5|angle legs|no angle combo/i);
    }
  });

  it("PickLegRow source uses picks-only best line helper", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/PickLegRow.tsx"),
      "utf8"
    );
    expect(src).toContain("formatBestLineForPicks");
    expect(src).not.toContain("LineMovementBadge");
  });

  it("best price line labels Best and optional Your best", () => {
    const leg = pool.find((p) => p.bookiePrices && Object.keys(p.bookiePrices).length > 2);
    expect(leg).toBeTruthy();
    const line = formatBestVsYourBookieLine(leg!, "Sportsbet");
    expect(line).toMatch(/^Best: \$/);
  });

  it("leg row Why rows omit negative matchup copy", () => {
    const leg = pool[0]!;
    const lines = legRowReasonLines(leg).map((r) => r.text);
    const filtered = filterRenderableReasonTexts(lines);
    expect(filtered.every((t) => !/size vs|role risk:/i.test(t))).toBe(true);
  });
});