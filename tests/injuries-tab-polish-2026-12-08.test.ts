/**
 * @vitest-environment jsdom
 */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildPitLogsMap } from "../lib/point-in-time-audit";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules";
import { applyPlaybookToPicks } from "../lib/playbook/apply";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk";
import { applyTeammateContingentBuildReasons } from "../lib/teammate-contingent-leg-reason";
import {
  buildInjuriesTabSeenSnapshot,
  injuriesTabScopeKey,
  readInjuriesTabSeenSnapshot,
  unseenInjuryCount,
  type InjuryPanelContext,
} from "../lib/injuries-tab-seen";
import {
  recordInjuryStatusChanges,
  emptyInjuryStatusHistory,
} from "../lib/injury-status-history";
import { refineInjuryOfficialFlags } from "../lib/injury-official-coverage";
import { AWAITING_OFFICIAL_REPORT_FLAG } from "../lib/injury-admin-flags";
import { legRowReasonLines } from "../lib/leg-row-reasons";
import { legRowReasonInjuryOpts } from "../lib/game-log-cache-ui";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { RostersFile } from "../lib/rosters-file";
import { InjuriesScreen } from "../src/screens/InjuriesScreen";
import type { DataBundle } from "../src/hooks/useData";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-08";

function loadFromDataBranch(rel: string): string {
  return execFileSync("git", ["show", `origin/data:public/data/${rel}`], {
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
  return { slate, injuries, picks, cache, logsByPlayer, rosters };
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
  applyTeammateContingentBuildReasons({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    cache: bundle.cache,
  });
  return cloned;
}

describe("injuries tab polish 2026-12-08", () => {
  it("Injuries screen has no What's new block", () => {
    const bundle = loadDec8Bundle();
    const data = {
      slate: bundle.slate,
      injuries: bundle.injuries,
      picks: bundle.picks,
      gameLogCache: bundle.cache,
      injuryStatusHistory: { version: 1, changes: [] },
      meta: { injuriesAtTip: bundle.injuries },
    } as unknown as DataBundle;
    const html = renderToStaticMarkup(
      createElement(InjuriesScreen, {
        data,
        slateDate: SLATE_DATE,
        todayDate: SLATE_DATE,
        tomorrowDate: null,
        viewerTodayYmd: SLATE_DATE,
        onSlateDateChange: () => {},
      })
    );
    expect(html).not.toContain("data-testid=\"injuries-whats-new\"");
    expect(fs.existsSync(path.join(REPO, "src/components/InjuriesWhatsNew.tsx"))).toBe(
      false
    );
  });

  it("Out→Out is not a status-history change or unseen highlight", () => {
    let history = emptyInjuryStatusHistory();
    const row: InjuryEntry = {
      playerId: "p",
      playerName: "Test",
      teamId: "1",
      teamName: "T",
      gameId: "g",
      status: "Out",
      source: "ESPN",
      updatedAt: "2026-12-08T10:00:00.000Z",
      statusChangedAt: "2026-12-08T10:00:00.000Z",
    };
    history = recordInjuryStatusChanges(history, {
      slateDate: SLATE_DATE,
      previous: [{ ...row, source: "NBA Official", updatedAt: "2026-12-07T10:00:00.000Z" }],
      next: [row],
      observedAt: "2026-12-08T10:00:00.000Z",
    });
    expect(history.changes.some((c) => c.fromStatus === "Out" && c.toStatus === "Out")).toBe(
      false
    );

    const scope = injuriesTabScopeKey(SLATE_DATE, null);
    const game: SlateGame = {
      id: "g",
      startTime: "2026-12-08T23:00:00.000Z",
      startTimeSydney: "10:00 am",
      homeTeam: "H",
      awayTeam: "A",
      homeTeamId: "1",
      awayTeamId: "2",
      homeB2B: false,
      awayB2B: false,
      status: "scheduled",
    };
    const ctx1: InjuryPanelContext = {
      todayDate: SLATE_DATE,
      tomorrowDate: null,
      today: { slate: [game], injuries: [row], picks: [] },
      next: null,
      now: new Date("2026-12-08T12:00:00.000Z"),
      logsByPlayer: new Map(),
      teamPlayerIdsByTeam: new Map(),
      namesByPlayer: new Map(),
      positionByPlayer: new Map(),
    };
    localStorage.clear();
    const snap = buildInjuriesTabSeenSnapshot(scope, ctx1);
    localStorage.setItem("nba-edge-injuries-tab-seen-v1", JSON.stringify(snap));
    const bumped = {
      ...row,
      updatedAt: "2026-12-08T11:00:00.000Z",
      source: "ESPN",
    };
    const ctx2 = { ...ctx1, today: { ...ctx1.today, injuries: [bumped] } };
    expect(unseenInjuryCount(readInjuriesTabSeenSnapshot(scope), ctx2)).toBe(0);
  });

  it("long-term ESPN outs (Butler / Payton II) lack Awaiting when feed is stale", () => {
    const bundle = loadDec8Bundle();
    const torGame = bundle.slate.find((g) => g.id === "401937104")!;
    const staleIso = "2026-12-01T10:00:00.000Z";
    const longTerm: InjuryEntry[] = [
      {
        playerId: "6430",
        playerName: "Jimmy Butler III",
        teamId: "9",
        teamName: "Golden State Warriors",
        gameId: bundle.slate.find((g) => /pelicans|warriors/i.test(`${g.awayTeam}${g.homeTeam}`))!.id,
        status: "Out",
        source: "ESPN",
        updatedAt: staleIso,
        firstObservedAt: staleIso,
        adminFlags: ["Not on parsed official report"],
      },
      {
        playerId: "3136776",
        playerName: "Gary Payton II",
        teamId: "9",
        teamName: "Golden State Warriors",
        gameId: bundle.slate.find((g) => /pelicans|warriors/i.test(`${g.awayTeam}${g.homeTeam}`))!.id,
        status: "Out",
        source: "ESPN",
        updatedAt: staleIso,
        firstObservedAt: staleIso,
        adminFlags: ["Not on parsed official report"],
      },
      {
        playerId: "4395625",
        playerName: "RJ Barrett",
        teamId: "28",
        teamName: "Toronto Raptors",
        gameId: torGame.id,
        status: "Questionable",
        source: "ESPN",
        updatedAt: "2026-12-08T06:00:00.000Z",
        firstObservedAt: "2026-12-06T06:00:00.000Z",
      },
    ];
  const official = new Set(
      bundle.injuries
        .filter((i) => i.source === "NBA Official")
        .map((i) => i.playerName.split(" ").pop()!.toLowerCase())
    );
    const refined = refineInjuryOfficialFlags(longTerm, bundle.slate, official);
    for (const name of [/butler/i, /payton ii/i]) {
      const row = refined.find((i) => name.test(i.playerName) && i.status === "Out");
      expect(row).toBeTruthy();
      const flags = row!.adminFlags ?? [];
      expect(flags).not.toContain(AWAITING_OFFICIAL_REPORT_FLAG);
    }
  });

  it("Scottie Barnes 30+ pts shows Barrett sits contingent line", () => {
    const bundle = loadDec8Bundle();
    const torGame = bundle.slate.find((g) => g.id === "401937104")!;
    const barrettQ: InjuryEntry = {
      playerId: "4395625",
      playerName: "RJ Barrett",
      teamId: "28",
      teamName: "Toronto Raptors",
      gameId: torGame.id,
      status: "Questionable",
      source: "NBA Official",
      updatedAt: "2026-12-08T08:00:00.000Z",
      statusChangedAt: "2026-12-08T08:00:00.000Z",
    };
    // Data branch may already list Barrett Out — replace so tip status is Q.
    bundle.injuries = [
      ...bundle.injuries.filter((i) => i.playerId !== barrettQ.playerId),
      barrettQ,
    ];
    const tagged = tagPlaybook(bundle.picks, bundle);
    const barnes = tagged.find(
      (p) => /scottie barnes/i.test(p.playerName) && p.market === "pts" && p.line >= 30
    );
    expect(barnes).toBeTruthy();
    const contingent = (barnes!.reasons ?? []).find((r) => /^if barrett sits:/i.test(r.text));
    expect(contingent?.text).toMatch(/if barrett sits: barnes \+11 pts in 5 games without him/i);

    const atTip = bundle.injuries;
    const ruledOut = bundle.injuries.map((i) =>
      /rj barrett/i.test(i.playerName) ? { ...i, status: "Out" as const } : i
    );
    const opts = legRowReasonInjuryOpts(ruledOut, atTip, bundle.cache);
    const lines = legRowReasonLines(barnes!, undefined, opts);
    expect(lines.some((l) => /barrett out →/i.test(l.text))).toBe(true);
  }, 120_000);
});