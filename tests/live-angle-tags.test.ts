import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { runLivePipeline } from "../scripts/run-live";

const FIX = path.join(import.meta.dirname, "fixtures/live-angle-2026-12-04");
const REPO = path.resolve(import.meta.dirname, "..");

function copyFixture(outDir: string): void {
  fs.mkdirSync(path.join(outDir, "2026-12-04"), { recursive: true });
  fs.copyFileSync(path.join(FIX, "slate.json"), path.join(outDir, "2026-12-04", "slate.json"));
  fs.copyFileSync(path.join(FIX, "injuries.json"), path.join(outDir, "2026-12-04", "injuries.json"));
  fs.copyFileSync(path.join(FIX, "injuries.json"), path.join(outDir, "injuries.json"));
  fs.copyFileSync(path.join(FIX, "rosters.json"), path.join(outDir, "rosters.json"));
  fs.copyFileSync(path.join(FIX, "game-log-cache.json"), path.join(outDir, "game-log-cache.json"));
  fs.writeFileSync(path.join(outDir, "odds-cache.json"), "{}\n");
}

function tagged(picks: PickLeg[]): PickLeg[] {
  return picks.filter((p) => (p.tags ?? []).some((t) => t.startsWith("playbook:")));
}

describe("live angle tags", () => {
  const prev = process.env.NBA_EDGE_CACHE_ONLY;
  const prevSkip = process.env.SKIP_ODDS_PULL;
  let outDir = "";

  afterEach(() => {
    if (prev == null) delete process.env.NBA_EDGE_CACHE_ONLY;
    else process.env.NBA_EDGE_CACHE_ONLY = prev;
    if (prevSkip == null) delete process.env.SKIP_ODDS_PULL;
    else process.env.SKIP_ODDS_PULL = prevSkip;
    if (outDir) fs.rmSync(outDir, { recursive: true, force: true });
  });

  it("tags the 4 Dec slate from the live entry point", async () => {
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), "live-angles-"));
    copyFixture(outDir);
    process.env.NBA_EDGE_CACHE_ONLY = "1";
    process.env.SKIP_ODDS_PULL = "1";
    delete process.env.ODDS_API_KEY;
    await runLivePipeline(REPO, outDir, {
      skipOfficialPublish: true,
      now: new Date("2026-12-03T22:00:00.000Z"),
    });
    const picks = JSON.parse(
      fs.readFileSync(path.join(outDir, "2026-12-04", "picks.json"), "utf8")
    ) as PickLeg[];
    const giddey = picks.find((p) => p.playerName === "Josh Giddey" && p.market === "ast" && p.line === 10);
    const buzelis = picks.find((p) => p.playerName === "Matas Buzelis" && p.market === "pts" && p.line === 20);
    const nurkic = picks.find((p) => p.playerName === "Jusuf Nurkic" && p.market === "ast" && p.line === 7);
    const scoot = picks.find((p) => p.playerName === "Scoot Henderson" && p.market === "pts" && p.line === 15);
    expect(giddey?.reasonLine).toMatch(/Powell/);
    expect(giddey?.tags.some((t) => t.startsWith("playbook:"))).toBe(true);
    expect(buzelis?.reasonLine).toMatch(/Powell/);
    expect(buzelis?.tags.some((t) => t.startsWith("playbook:"))).toBe(true);
    expect(nurkic?.tags.some((t) => t.startsWith("playbook:"))).toBe(false);
    expect(nurkic?.reasonLine ?? "").not.toMatch(/11\.0 ast,.*season 11\.0/);
    expect(scoot?.reasonLine).toMatch(/Lillard/);
    expect(scoot?.tags.some((t) => t.startsWith("playbook:"))).toBe(true);
    expect(tagged(picks).length).toBeGreaterThan(20);
  }, 60_000);
});
