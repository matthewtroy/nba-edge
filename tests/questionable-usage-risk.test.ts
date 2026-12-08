import { execFileSync } from "child_process";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildPitLogsMap } from "../lib/point-in-time-audit";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules";
import { applyPlaybookToPicks } from "../lib/playbook/apply";
import { buildMultis } from "../lib/multis";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import {
  applyQuestionableUsageRiskRules,
  formatQuestionableUsageRiskLine,
  legReliesOnTeammateAbsence,
  questionableUsageRisksForLeg,
} from "../lib/questionable-usage-risk";
import { legRowReasonLines } from "../lib/leg-row-reasons";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { RostersFile } from "../lib/rosters-file";
import { injuryAlertsSinceLock } from "../lib/injury-alerts";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-08";
const DATA_BRANCH_REF = "60781504";

function loadFromDataBranch(rel: string): string {
  return execFileSync("git", ["show", `${DATA_BRANCH_REF}:public/data/${rel}`], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function loadDec8Bundle() {
  const slate = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/slate.json`)) as SlateGame[];
  let injuries = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/injuries.json`)) as InjuryEntry[];
  const picks = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/picks.json`)) as PickLeg[];
  const cache = JSON.parse(loadFromDataBranch("game-log-cache.json")) as GameLogCacheFile;
  const rosters = JSON.parse(loadFromDataBranch("rosters.json")) as RostersFile;
  injuries = alignInjuryEntriesToSlateRoster(injuries, slate, rosters);
  const logsFromCache = new Map<string, import("../lib/types").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    SLATE_DATE,
    new Set(slate.map((g) => g.id))
  );
  return { slate, injuries, picks, cache, logsByPlayer };
}

function tagPlaybook(picks: PickLeg[], bundle: ReturnType<typeof loadDec8Bundle>): PickLeg[] {
  const cloned = structuredClone(picks);
  applyLegRules({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: SLATE_DATE,
    cache: bundle.cache,
  });
  applyPlaybookToPicks({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: SLATE_DATE,
    rootDir: REPO,
  });
  sanitizePlaybookTagsAfterRules(cloned, bundle.logsByPlayer);
  applyQuestionableUsageRiskRules({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    cache: bundle.cache,
  });
  return cloned;
}

describe("questionable usage-sharing teammate risk", () => {
  it("2026-12-08: Podziemski 15+ pts shows Curry risk and skips Main Play while Curry is Questionable", () => {
    const bundle = loadDec8Bundle();
    const curry = bundle.injuries.find((i) => /curry/i.test(i.playerName))!;
    expect(curry.status).toBe("Questionable");

    const tagged = tagPlaybook(bundle.picks, bundle);
    const pod15 = tagged.find(
      (p) => /podziemski/i.test(p.playerName) && p.market === "pts" && p.line === 15
    );
    expect(pod15).toBeTruthy();
    expect(legReliesOnTeammateAbsence(pod15!, bundle.injuries, bundle.logsByPlayer)).toBe(
      true
    );

    const risks = questionableUsageRisksForLeg({
      leg: pod15!,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
      cache: bundle.cache,
    });
    expect(risks.some((r) => /curry/i.test(r.injury.playerName))).toBe(true);

    expect((pod15!.reasons ?? []).some((r) => /risk:\s*curry questionable/i.test(r.text))).toBe(
      true
    );
    const rowLines = legRowReasonLines(pod15!);
    expect(rowLines.some((r) => /risk:\s*curry questionable/i.test(r.text))).toBe(true);
    expect(pod15!.questionableUsageBlocked).toBe(true);

    const { bets } = buildMultis(
      tagged,
      bundle.slate.length,
      50,
      undefined,
      bundle.logsByPlayer,
      undefined,
      bundle.slate
    );
    const main = bets.find((b) => b.type === "mainPlay");
    const mainLegs = (main?.legs ?? [])
      .map((id) => tagged.find((p) => p.id === id))
      .filter(Boolean) as PickLeg[];
    expect(mainLegs.some((l) => l.id === pod15!.id)).toBe(false);
  }, 120_000);

  it("Curry Questionable → Out clears usage block and alerts", () => {
    const bundle = loadDec8Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const pod15 = tagged.find(
      (p) => /podziemski/i.test(p.playerName) && p.market === "pts" && p.line === 15
    )!;

    const locked = structuredClone(bundle.injuries);
    const ruledOut = structuredClone(bundle.injuries).map((i) =>
      /curry/i.test(i.playerName) ? { ...i, status: "Out" as const } : i
    );
    const alerts = injuryAlertsSinceLock(locked, ruledOut);
    expect(alerts.some((a) => /curry/i.test(a) && /ruled out/i.test(a))).toBe(true);

    const reclone = structuredClone(bundle.picks);
    applyQuestionableUsageRiskRules({
      picks: reclone,
      injuries: ruledOut,
      logsByPlayer: bundle.logsByPlayer,
      cache: bundle.cache,
    });
    const podAfter = reclone.find((p) => p.id === pod15.id)!;
    expect(podAfter.questionableUsageBlocked).not.toBe(true);
    expect((podAfter.reasons ?? []).some((r) => /^risk:/i.test(r.text))).toBe(false);
  }, 120_000);

  it("formats measured split on risk line when lifts exist", () => {
    const leg = {
      playerName: "Brandin Podziemski",
      market: "pts",
    } as PickLeg;
    const line = formatQuestionableUsageRiskLine(leg, {
      injury: {
        playerId: "1",
        playerName: "Stephen Curry",
        teamId: "9",
        teamName: "Golden State Warriors",
        gameId: "g",
        status: "Questionable",
        source: "t",
        updatedAt: "",
      },
      lifts: {
        min: 2,
        started: 0,
        fga: 1,
        fg3a: 0,
        fta: 0,
        usage: 1.2,
        pts: 2.1,
        reb: 0,
        ast: 0,
        threes: 0,
        q1pts: 0,
        q1reb: 0,
        q1ast: 0,
        potAst: 0,
        rebChances: 0,
        trackingSource: "none",
        withoutN: 4,
        withN: 6,
        confidence: 1,
        consistency: 1,
        recency: 1,
      },
    });
    expect(line).toMatch(/Risk: Curry questionable/);
    expect(line).toMatch(/fewer pts with him/);
  });
});