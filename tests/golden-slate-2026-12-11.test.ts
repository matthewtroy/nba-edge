import { describe, expect, it } from "vitest";
import { assertGoldenSlate, formatGoldenFailures } from "../lib/golden-slate-assert";
import { runGoldenSlateOffline } from "../lib/golden-slate-run";

describe("golden slate regression — 2026-12-11", () => {
  it("offline pipeline + card builders match green Actions floors", () => {
    const result = runGoldenSlateOffline();
    const failures = assertGoldenSlate(result);
    expect(failures, formatGoldenFailures(failures)).toEqual([]);
  }, 180_000);
});