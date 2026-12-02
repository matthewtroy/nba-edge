import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveScoutPriorSlateGames } from "../lib/scout-slate";
import { scoutLogPropsProbe, scoutLogSkip } from "../lib/scout-log";
import {
  planScoutOddsTick,
  scoutOddsDeclineReason,
  scoutPipelineEnvBlock,
  scoutPullTriggerFromPlan,
} from "../lib/scout-tick";
import { emptyScoutMeta } from "../lib/scout-budget";
import type { SlateGame } from "../lib/types";

const game = (id: string, startTime: string, status: string): SlateGame => ({
  id,
  startTime,
  startTimeSydney: "—",
  homeTeam: "H",
  awayTeam: "A",
  homeTeamId: "1",
  awayTeamId: "2",
  homeB2B: false,
  awayB2B: false,
  status,
});

describe("scout run-live tick (2 Dec finals → 3 Dec target)", () => {
  const now = new Date("2026-12-02T07:16:30.000Z");
  /** Last tip ~17:30 Sydney (06:30Z); tick 07:16:30Z = 18:16 Sydney after finals. */
  const priorFinals = [
    game("g1", "2026-12-02T06:00:00.000Z", "final"),
    game("g2", "2026-12-02T06:30:00.000Z", "final"),
  ];
  const nextOpen = [
    game("g3", "2026-12-03T11:00:00.000Z", "scheduled"),
    game("g4", "2026-12-03T12:30:00.000Z", "scheduled"),
  ];
  let tmp: string;

  afterEach(() => {
    if (tmp && fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("prior slate uses persisted today when live board is empty", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scout-slate-"));
    const ymd = "2026-12-02";
    fs.mkdirSync(path.join(tmp, ymd), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, ymd, "slate.json"),
      JSON.stringify(priorFinals)
    );
    const prior = resolveScoutPriorSlateGames(tmp, [], now);
    expect(prior.map((g) => g.id)).toEqual(["g1", "g2"]);
  });

  it("props probe due at 07:16Z with finals on 2 Dec and target 3 Dec", () => {
    const meta = emptyScoutMeta(now);
    const plan = planScoutOddsTick(
      now,
      meta,
      priorFinals,
      "2026-12-03",
      10_000,
      false
    );
    expect(plan.windowOpen).toBe(true);
    expect(plan.propsProbeDue).toBe(true);
    expect(scoutPullTriggerFromPlan(plan)).toBeNull();
    expect(scoutLogPropsProbe(1, true)).toBe(
      "scout: props probe · 1 credits · posted yes"
    );
  });

  it("full scout pull after props posted", () => {
    const meta = {
      ...emptyScoutMeta(now),
      propsPostedForTarget: true as const,
      pullSlotsTargetSlateDate: "2026-12-03",
    };
    const plan = planScoutOddsTick(
      now,
      meta,
      priorFinals,
      "2026-12-03",
      10_000,
      true
    );
    expect(plan.scoutPullDue).toBe(true);
    expect(scoutPullTriggerFromPlan(plan)).toBe("scout");
  });

  it("decline when scout window closed", () => {
    const early = new Date("2026-12-02T04:00:00.000Z");
    const plan = planScoutOddsTick(
      early,
      emptyScoutMeta(early),
      priorFinals,
      "2026-12-03",
      10_000,
      false
    );
    expect(plan.windowOpen).toBe(false);
    expect(scoutLogSkip(scoutOddsDeclineReason(plan, emptyScoutMeta(early), early, 10_000))).toBe(
      "scout: skip — scout window closed"
    );
  });

  it("skip odds env blocks scout pipeline", () => {
    expect(
      scoutPipelineEnvBlock({
        scoutMode: true,
        publishNowProbeOnly: false,
        fromLive: false,
        skipOddsEnv: true,
        scheduled950: false,
        publishNow: false,
      })
    ).toBe("skip odds");
  });

  it("probe stub marks props posted for follow-up pull", async () => {
    vi.doMock("../scripts/publish-now-probe.js", () => ({
      runPublishNowProbe: vi.fn().mockResolvedValue({
        listed: 4,
        total: 8,
        remaining: 9_000,
        probedGames: [],
        anyProbedHasProps: true,
        creditsUsed: 1,
      }),
    }));
    const { runPublishNowProbe } = await import("../scripts/publish-now-probe.js");
    const probe = await runPublishNowProbe("fake-key", nextOpen);
    expect(probe.anyProbedHasProps).toBe(true);
    const afterProbe = planScoutOddsTick(
      now,
      { ...emptyScoutMeta(now), propsPostedForTarget: true },
      priorFinals,
      "2026-12-03",
      probe.remaining,
      true
    );
    expect(scoutPullTriggerFromPlan(afterProbe)).toBe("scout");
  });
});