import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it, afterEach } from "vitest";
import { gunzipSync } from "zlib";
import {
  appendOddsArchivePayload,
  countOddsArchiveFiles,
  estimateOddsArchiveBytesPerNight,
} from "../lib/odds-archive";

describe("odds archive gzip", () => {
  let tmp = "";

  afterEach(() => {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("appends gzip payload and never shrinks count", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "odds-arch-"));
    const at = new Date("2026-11-30T10:15:00.000Z");
    appendOddsArchivePayload(tmp, "evt1", { ok: true }, at);
    appendOddsArchivePayload(tmp, "evt1", { ok: true, n: 2 }, new Date("2026-11-30T10:20:00.000Z"));
    expect(countOddsArchiveFiles(tmp)).toBe(2);
    const file = path.join(tmp, "odds-archive/2026-11-30/evt1-1015.json.gz");
    const raw = gunzipSync(fs.readFileSync(file));
    expect(JSON.parse(raw.toString())).toEqual({ ok: true });
  });

  it("doc size estimate is stable", () => {
    expect(estimateOddsArchiveBytesPerNight()).toBe(10 * 4 * 35_000);
  });
});