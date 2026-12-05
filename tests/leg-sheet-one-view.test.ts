/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const root = process.cwd();
const legSheet = fs.readFileSync(path.join(root, "src/components/LegSheet.tsx"), "utf8");
const picksRow = fs.readFileSync(path.join(root, "src/components/PickLegRow.tsx"), "utf8");
const multiRow = fs.readFileSync(path.join(root, "src/components/MultiLegRow.tsx"), "utf8");
const multiCard = fs.readFileSync(path.join(root, "src/components/MultiCard.tsx"), "utf8");
const priceLib = fs.readFileSync(path.join(root, "lib/price-vs-fair.ts"), "utf8");

describe("leg sheet one scrollable view", () => {
  it("merges overview and stats without tabs", () => {
    expect(legSheet).toContain('data-testid="leg-sheet-scroll"');
    expect(legSheet).not.toContain("leg-sheet-tabs");
    expect(legSheet).not.toContain("leg-sheet-overview");
    expect(legSheet).toContain("LegSheetStats");
    const hero = legSheet.indexOf('data-testid="leg-sheet-hero"');
    const why = legSheet.indexOf('data-testid="leg-sheet-why"');
    const stats = legSheet.indexOf("<LegSheetStats");
    const risks = legSheet.indexOf('data-testid="leg-sheet-risks"');
    expect(hero).toBeGreaterThan(-1);
    expect(why).toBeGreaterThan(hero);
    expect(stats).toBeGreaterThan(why);
    if (risks > 0) expect(risks).toBeGreaterThan(stats);
  });
});

describe("no fair dollar or arrow move in picks/cards/sheet", () => {
  it("lib price copy is edge badge only", () => {
    expect(priceLib).not.toMatch(/fair \$/);
  });

  it("pick and multi rows drop Fair line and line movement badge", () => {
    expect(picksRow).not.toMatch(/Fair \{leg\.fairPrice/);
    expect(picksRow).not.toContain("LineMovementBadge");
    expect(multiRow).not.toContain("LineMovementBadge");
    expect(multiRow).not.toMatch(/Fair \{leg\.fairPrice/);
    expect(multiRow).toContain("leg-edge-badge");
    expect(multiCard).not.toContain("LineMovementBadge");
    expect(legSheet).not.toContain("LineMovementBadge");
    expect(legSheet).not.toContain("PriceVsFairLine");
  });
});