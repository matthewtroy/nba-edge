import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tryAcquireSweepLock } from "../lib/sweep-meta";

describe("runInjurySweep skip mode", () => {
  const dirs: string[] = [];
  const prevCwd = process.cwd();

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.chdir(prevCwd);
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
    dirs.length = 0;
    vi.restoreAllMocks();
    delete process.env.INJURY_SWEEP_SOURCE;
  });

  it("logs concurrent sweep skipped when lock held", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "inj-skip-"));
    dirs.push(root);
    fs.mkdirSync(path.join(root, "public/data"), { recursive: true });
    process.chdir(root);
    tryAcquireSweepLock(path.join(root, "public/data"), "injury-sweep");

    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });

    vi.doMock("../lib/restore-data-branch.js", () => ({
      restorePersistedDataFromBranch: () => ({ restored: [], oddsMapKeys: 0, dataRef: null }),
      DataBranchRestoreError: class extends Error {},
    }));
    vi.doMock("../lib/injury-status-history.js", () => ({
      refreshInjuryStatusHistoryFile: () => undefined,
      INJURY_STATUS_HISTORY_FILE: "injury-status-history.json",
    }));

    const { runInjurySweep } = await import("../scripts/injury-sweep.js");
    await runInjurySweep();

    expect(logs.some((l) => l.includes("concurrent sweep skipped"))).toBe(true);
    logSpy.mockRestore();
  });
});