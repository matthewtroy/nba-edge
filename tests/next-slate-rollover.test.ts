import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import type { SlateGame } from "../lib/types";
import {
  nextSlateGamesFromMerged,
  planScoreboardSlates,
  resolveSlatesToPublish,
} from "../lib/slate-retention";
import { buildDataIndex } from "../lib/data-index";
import {
  expectedNextSlateFolderYmd,
  indexTodayDateLagDays,
  nextSlateRolloverAlertLines,
} from "../lib/next-slate-rollover-alerts";

function game(
  id: string,
  iso: string,
  status = "scheduled",
  home = "Miami Heat",
  away = "Indiana Pacers"
): SlateGame {
  return {
    id,
    startTime: iso,
    startTimeSydney: "",
    homeTeam: home,
    awayTeam: away,
    homeTeamId: "14",
    awayTeamId: "11",
    homeB2B: false,
    awayB2B: false,
    status,
  };
}

/** Sydney 7 Dec 2026 3:46pm — all 7 Dec slate final, US Mon 7 Dec → Sydney 8 Dec. */
const afterDec7Finals = new Date("2026-12-07T04:46:00.000Z");

describe("next slate rollover after 7 Dec 2026 finals", () => {
  const dec7Finals = [
    {
      ...game("d7a", "2026-12-07T03:00:00.000Z", "final"),
      finalAt: "2026-12-07T05:30:00.000Z",
    },
    {
      ...game("d7b", "2026-12-07T06:00:00.000Z", "final"),
      finalAt: "2026-12-07T08:15:00.000Z",
    },
  ];
  const dec8Open = [
    game("d8a", "2026-12-08T00:30:00.000Z", "scheduled"),
    game("d8b", "2026-12-08T02:00:00.000Z", "scheduled"),
  ];
  const merged = [...dec7Finals, ...dec8Open];

  it("planScoreboardSlates selects Sydney 2026-12-08 after 7 Dec finals", () => {
    const plan = planScoreboardSlates(merged, afterDec7Finals);
    expect(plan.today).toHaveLength(2);
    expect(plan.tomorrow.map((g) => g.id)).toEqual(["d8a", "d8b"]);
    const slates = resolveSlatesToPublish(plan, merged);
    expect(slates).toHaveLength(2);
    expect(nextSlateGamesFromMerged(merged, afterDec7Finals).map((g) => g.id)).toEqual([
      "d8a",
      "d8b",
    ]);
    expect(expectedNextSlateFolderYmd(merged, afterDec7Finals)).toBe("2026-12-08");
  });

  it("skips an empty Sydney calendar day (US Thanksgiving gap pattern)", () => {
    const thuNight = new Date("2026-11-26T11:00:00.000Z");
    const finalThu = game("thu", "2026-11-25T22:00:00.000Z", "post");
    const satGames = JSON.parse(
      fs.readFileSync(
        path.join(import.meta.dirname, "fixtures/next-slate/2026-11-28-pre-odds.json"),
        "utf8"
      )
    ).slate as SlateGame[];
    const plan = planScoreboardSlates([finalThu, ...satGames], thuNight);
    expect(plan.tomorrow).toHaveLength(11);
    expect(satGames[0] && plan.tomorrow[0]?.id).toBeTruthy();
  });

  it("buildDataIndex rolls todayDate and tomorrowDate on 7 Dec Sydney", () => {
    const index = buildDataIndex(
      [
        {
          date: "2026-12-07",
          status: "locked_at_tip",
          statusLabel: "Locked",
          gameCount: 2,
          legCount: 1,
          multiCount: 1,
          lastUpdated: afterDec7Finals.toISOString(),
        },
        {
          date: "2026-12-08",
          status: "draft",
          statusLabel: "Draft",
          gameCount: 2,
          legCount: 0,
          multiCount: 0,
          lastUpdated: afterDec7Finals.toISOString(),
          firstTipIso: "2026-12-08T00:30:00.000Z",
        },
      ],
      afterDec7Finals
    );
    expect(index.todayDate).toBe("2026-12-07");
    expect(index.tomorrowDate).toBe("2026-12-08");
    expect(index.nextSlateDate).toBe("2026-12-08");
    expect(index.nextPublishAt).toBe("2026-12-07T08:00:00.000Z");
  });

  it("errors when prior slate final 30+ min with no next folder", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nba-rollover-"));
  try {
    const staleIndex = {
      updatedAt: afterDec7Finals.toISOString(),
      todayDate: "2026-12-05",
      tomorrowDate: "2026-12-06",
      defaultDate: "2026-12-06",
      dates: [],
    };
    const thirtyFiveMinAfterLastFinal = new Date("2026-12-07T09:00:00.000Z");
    const lines = nextSlateRolloverAlertLines({
      now: thirtyFiveMinAfterLastFinal,
      dataRoot: tmp,
      index: staleIndex,
      priorSlate: dec7Finals,
      expectedNextFolder: "2026-12-08",
    });
    expect(lines.some((l) => l.includes("no folder public/data/2026-12-08"))).toBe(true);
    expect(lines.some((l) => l.includes("todayDate 2026-12-05 lags"))).toBe(true);
    expect(indexTodayDateLagDays(staleIndex, thirtyFiveMinAfterLastFinal)).toBe(2);
  } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});