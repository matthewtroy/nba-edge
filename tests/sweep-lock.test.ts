import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  finishSweepRun,
  readSweepMeta,
  tryAcquireSweepLock,
} from "../lib/sweep-meta";

describe("sweep-meta lock", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
    dirs.length = 0;
  });

  function tempOut(): string {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-lock-"));
    dirs.push(d);
    return d;
  }

  it("concurrent sweep skipped while lock active", () => {
    const out = tempOut();
    const now = new Date("2026-12-01T02:00:00.000Z");
    const first = tryAcquireSweepLock(out, "pipeline", now);
    expect(first.acquired).toBe(true);
    const second = tryAcquireSweepLock(out, "injury-sweep", now);
    expect(second.acquired).toBe(false);
    expect(second.reason).toMatch(/lock held/);
  });

  it("finishSweepRun clears lock and sets lastSweepAt", () => {
    const out = tempOut();
    const now = new Date("2026-12-01T02:00:00.000Z");
    tryAcquireSweepLock(out, "injury-sweep", now);
    finishSweepRun(out, "injury-sweep", now);
    const meta = readSweepMeta(out);
    expect(meta?.lastSweepAt).toBe(now.toISOString());
    expect(meta?.lastSource).toBe("injury-sweep");
    expect(meta?.sweepLockUntil).toBeUndefined();
    expect(meta?.sweepLockHolder).toBeUndefined();
  });
});