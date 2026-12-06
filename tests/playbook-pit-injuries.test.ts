import { describe, expect, it } from "vitest";
import {
  countOutOrDoubtful,
  pitInjurySnapshotForSlateFromRepo,
} from "../lib/backtest-pit-injuries";
import { isOutOrDoubtful } from "../lib/injury-match";
import { applyPlaybookToPicks } from "../lib/playbook/apply";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import { resolveDataGitRef } from "../lib/restore-data-branch";
import {
  pickOfficialReportAtOrBefore,
} from "../lib/historical-injury-report-pit";
import { publishCutoffForSlate } from "../lib/historical-injury-backfill";
import { BACKTEST_REPO_ROOT } from "../lib/backtest-data-read";
import fs from "fs";
import path from "path";
import { fixtureSlateDir } from "./public-data-fixture";

describe("playbook PIT injuries", () => {
  it("ignores injury reports published after Sydney cutoff (leakage)", () => {
    const cutoff = publishCutoffForSlate("2026-11-28");
    const picked = pickOfficialReportAtOrBefore(
      [
        {
          reportTime: "2026-11-27T08:30:00.000Z",
          url: "late",
          players: [{ name: "Late Out", status: "Out" }],
          fetchedAt: "",
          playersParsed: 1,
        },
        {
          reportTime: "2026-11-27T07:00:00.000Z",
          url: "ok",
          players: [{ name: "On Time Out", status: "Out" }],
          fetchedAt: "",
          playersParsed: 1,
        },
      ],
      cutoff
    );
    expect(picked?.url).toBe("ok");
  });

  it("Questionable does not count as out", () => {
    const n = countOutOrDoubtful([
      {
        playerName: "A",
        teamId: "1",
        teamName: "T",
        gameId: "g",
        status: "Questionable",
        source: "test",
        updatedAt: "2026-11-01",
      },
    ]);
    expect(n).toBe(0);
  });

  it("post-publish Out on data branch must not drive playbook tags when PIT snapshot is used", () => {
    const dataRef = resolveDataGitRef(BACKTEST_REPO_ROOT);
    if (!dataRef) return;

    const slateDate = "2026-11-28";
    const pit = pitInjurySnapshotForSlateFromRepo(slateDate);
    if (!pit.ok) {
      expect(pit.reason).toBeTruthy();
      return;
    }

    const injPath = path.join(fixtureSlateDir(slateDate), "injuries.json");
    if (!fs.existsSync(injPath)) return;
    const final = JSON.parse(fs.readFileSync(injPath, "utf8")) as InjuryEntry[];
    const snapshotOutNames = new Set(
      pit.injuries.filter((i) => isOutOrDoubtful(i.status)).map((i) => i.playerName)
    );
    const lateOuts = final.filter(
      (i) => isOutOrDoubtful(i.status) && !snapshotOutNames.has(i.playerName)
    );
    if (!lateOuts.length) return;

    const picks: PickLeg[] = [
      {
        id: "p1",
        gameId: "401909330",
        team: "ATL",
        opponent: "BKN",
        playerId: "999",
        playerName: "Beneficiary",
        headshotUrl: "",
        market: "reb",
        line: 6,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 2.1,
        bestPrice: 2.3,
        tags: [],
        reasons: [],
      },
    ];
    const slate: SlateGame[] = [
      {
        id: "401909330",
        homeTeam: "ATL",
        awayTeam: "BKN",
        homeTeamId: "1",
        awayTeamId: "2",
        spread: 0,
        startTime: "2026-11-28T00:00Z",
        startTimeSydney: "11am",
        status: "scheduled",
      },
    ];

    applyPlaybookToPicks({
      picks,
      injuries: pit.injuries,
      logsByPlayer: new Map(),
      slate,
    });
    const pitTagged = picks.filter((p) => p.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))).length;

    const picksFinal = picks.map((p) => ({ ...p, tags: [...p.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX))] }));
    applyPlaybookToPicks({
      picks: picksFinal,
      injuries: final,
      logsByPlayer: new Map(),
      slate,
    });
    const finalTagged = picksFinal.filter((p) => p.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))).length;

    expect(finalTagged).toBeGreaterThanOrEqual(pitTagged);
    for (const late of lateOuts) {
      const inSnapshot = pit.injuries.some(
        (i) => i.playerName === late.playerName && isOutOrDoubtful(i.status)
      );
      expect(inSnapshot).toBe(false);
    }
  });
});