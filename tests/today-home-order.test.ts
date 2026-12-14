import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("Today home card order", () => {
  it("Main Play → Booster → Double Up → Best Multi; no Cross-Game SGM", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/screens/TodayScreen.tsx"),
      "utf8"
    );
    const match = src.match(/const ORDER = \[([\s\S]*?)\] as const/);
    expect(match).toBeTruthy();
    const order = match![1];
    const mainIdx = order.indexOf('"mainPlay"');
    const boosterIdx = order.indexOf('"booster"');
    const doubleIdx = order.indexOf('"doubleUp"');
    const boostSgmIdx = order.indexOf('"boostSgm"');
    const crossIdx = order.indexOf('"crossGameSgm"');
    expect(mainIdx).toBeGreaterThan(-1);
    expect(boosterIdx).toBeGreaterThan(mainIdx);
    expect(doubleIdx).toBeGreaterThan(boosterIdx);
    expect(boostSgmIdx).toBeGreaterThan(doubleIdx);
    expect(crossIdx).toBe(-1);
  });
});
