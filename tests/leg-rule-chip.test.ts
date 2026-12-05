import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import {
  legAngleRuleChip,
  legRuleChipFromLeg,
} from "../lib/leg-display";
import { classifyLegAngleFirst, buildAngleFirstContext } from "../lib/angle-first-official";

const legSheet = readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);
const pickRow = readFileSync(
  path.join(process.cwd(), "src/components/PickLegRow.tsx"),
  "utf8"
);

describe("leg rule chips", () => {
  it('shows "No angle · price only" when price-only classification', () => {
    expect(
      legAngleRuleChip({
        angles: [],
        priceOnly: true,
      })
    ).toBe("No angle · price only");
  });

  it("derives playbook chip from tag", () => {
    const leg: PickLeg = {
      id: "x-reb-7",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "x",
      playerName: "Test",
      headshotUrl: "",
      market: "reb",
      line: 7,
      probability: 0.5,
      fairPrice: 2,
      takeAt: 2.1,
      tags: ["playbook:R2"],
      reasons: [],
    };
    expect(legRuleChipFromLeg(leg)).toBe("Playbook R2");
  });

  it("price-only admin note yields chip text", () => {
    const picks: PickLeg[] = [
      {
        id: "r-r",
        gameId: "g",
        team: "T",
        opponent: "O",
        playerId: "r",
        playerName: "Randle",
        headshotUrl: "",
        market: "pts",
        line: 20,
        probability: 0.7,
        fairPrice: 1.4,
        takeAt: 1.5,
        bestPrice: 1.48,
        tags: ["High probability"],
        reasons: [{ type: "form", text: "7/10 at this line" }],
        adminNotes: ["Angle-first: Price only (not on official card)"],
      },
    ];
    const ctx = buildAngleFirstContext({ picks });
    const cls = classifyLegAngleFirst(picks[0]!, ctx);
    expect(legRuleChipFromLeg(picks[0]!)).toBe("No angle · price only");
    if (cls.priceOnly) expect(legAngleRuleChip(cls)).toBe("No angle · price only");
  });

  it("PickLegRow shows rule chip; LegSheet overview omits playbook line", () => {
    expect(pickRow).toContain('data-testid="leg-rule-chip"');
    expect(legSheet).not.toContain('data-testid="leg-sheet-rule-chip"');
    expect(legSheet).toContain("leg-sheet-why");
    expect(legSheet).toContain("leg-sheet-overview");
  });
});