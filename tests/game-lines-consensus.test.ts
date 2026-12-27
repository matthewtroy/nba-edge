import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  consensusGameLinesFromEvent,
  impliedTeamTotals,
  spreadBlowoutRisk,
} from "../lib/game-lines-consensus";

const FIXTURE = path.join(process.cwd(), "tests/fixtures/odds-api/spreads-totals.json");

describe("game lines consensus", () => {
  it("median AU spread and total", () => {
    const payload = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
    const { spread, total } = consensusGameLinesFromEvent(payload, "San Antonio Spurs");
    expect(spread).toBeCloseTo(-3.75, 2);
    expect(total).toBeCloseTo(228, 0);
  });

  it("implied team totals from total and spread", () => {
    const imp = impliedTeamTotals(220, -10);
    expect(imp.home).toBeCloseTo(115, 1);
    expect(imp.away).toBeCloseTo(105, 1);
  });

  it("blowout at |spread| ≥ 9", () => {
    expect(spreadBlowoutRisk(-10)).toBe(true);
    expect(spreadBlowoutRisk(-9)).toBe(true);
    expect(spreadBlowoutRisk(8.5)).toBe(false);
  });
});