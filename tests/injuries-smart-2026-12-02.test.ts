/**
 * @vitest-environment jsdom
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { InjuryEntry, SlateGame } from "../lib/types";
import {
  statusTransitionOnLatestReport,
  type InjuryStatusHistoryFile,
} from "../lib/injury-status-history-ui";
import { standaloneInjuryBlocks } from "../lib/injuries-standalone";
import { sortInjuriesForDisplay } from "../lib/injuries-search";
import { playerFirstName } from "../lib/player-first-name";
import {
  buildBeneficiaryRowsForInjury,
} from "../lib/injury-beneficiary-board";
import { beneficiaryMinutesCause, causeEndsRiskLine } from "../lib/injury-rise-cause";
import {
  collectOfficialGaps,
  formatOfficialGapReportMarkdown,
  refineInjuryOfficialFlags,
} from "../lib/injury-official-coverage";
import { InjuryStatusTransition } from "../src/components/InjuryStatusTransition";
import { loadPlaybookFixture } from "../lib/playbook-fixture-harness";
import { isOutOrDoubtful } from "../lib/injury-match";
import { normalizePlayerName } from "../lib/player-names";

const FIXTURE = path.join(import.meta.dirname, "fixtures/playbook-2026-12-02");
const STORE_REPORT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/injuries-2026-12-02-report.md";

function loadFixtureSlate(): { injuries: InjuryEntry[]; slate: SlateGame[] } {
  const injuries = JSON.parse(
    fs.readFileSync(path.join(FIXTURE, "injuries.json"), "utf8")
  ) as InjuryEntry[];
  const slate = JSON.parse(
    fs.readFileSync(path.join(FIXTURE, "slate.json"), "utf8")
  ) as SlateGame[];
  return { injuries, slate };
}

describe("injuries smart coverage 2026-12-02", () => {
  it("status badge shows from→to only when latest report changed", () => {
    const now = new Date("2026-12-02T08:00:00.000Z");
    const history: InjuryStatusHistoryFile = {
      version: 1,
      changes: [
        {
          playerId: "p1",
          playerName: "Test",
          gameId: "g",
          slateDate: "2026-12-02",
          fromStatus: "Questionable",
          toStatus: "Out",
          observedAt: "2026-12-02T06:00:00.000Z",
        },
      ],
    };
    const row = statusTransitionOnLatestReport(
      history,
      {
        playerId: "p1",
        gameId: "g",
        status: "Out",
        statusChangedAt: "2026-12-02T06:00:00.000Z",
      },
      now
    );
    expect(row?.fromStatus).toBe("Questionable");
    const html = renderToStaticMarkup(
      createElement(InjuryStatusTransition, {
        playerId: "p1",
        gameId: "g",
        status: "Out",
        statusChangedAt: "2026-12-02T06:00:00.000Z",
        history,
        now,
      })
    );
    expect(html).toContain("Questionable");
    expect(html).toContain("Out");
    expect(html).not.toContain("Active");

    const stable = statusTransitionOnLatestReport(
      history,
      {
        playerId: "2595516",
        gameId: "401910071",
        status: "Out",
        statusChangedAt: "2026-11-30T23:00:00.000Z",
      },
      now
    );
    expect(stable).toBeNull();
  });

  it("orders by tip then team; players by first name", () => {
    const { injuries, slate } = loadFixtureSlate();
    const blocks = standaloneInjuryBlocks({
      today: { slate, injuries, injuriesAtTip: [] },
      now: new Date("2026-12-02T10:00:00.000Z"),
    });
    expect(blocks.length).toBeGreaterThan(0);
    for (let i = 1; i < blocks.length; i++) {
      expect(
        Date.parse(blocks[i]!.tipIso) - Date.parse(blocks[i - 1]!.tipIso)
      ).toBeGreaterThanOrEqual(0);
    }
    const hawks = blocks.find((b) => b.teamName === "Atlanta Hawks");
    expect(hawks).toBeTruthy();
    const names = sortInjuriesForDisplay(hawks!.injuries).map((i) =>
      playerFirstName(i.playerName)
    );
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
  });

  it("Hield minutes rise cites Powell out", () => {
    const bundle = loadPlaybookFixture(FIXTURE, "2026-12-02");
    const hieldLogs = bundle.logsByPlayer.get("2990984") ?? [];
    const injuries = bundle.injuries;
    const cause = beneficiaryMinutesCause({
      beneficiaryId: "2990984",
      beneficiaryName: "Buddy Hield",
      teamId: "4",
      injuries,
      logs: hieldLogs,
    });
    expect(cause?.kind).toBe("teammate_out");
    expect(cause?.line).toMatch(/Powell out since/i);
    expect(cause?.line).toMatch(/30|3[0-9] min last 5|min last 5/i);
  });

  it("Dosunmu rise cites Ball / Edwards / DiVincenzo", () => {
    const bundle = loadPlaybookFixture(FIXTURE, "2026-12-02");
    const dosLogs = (bundle.logsByPlayer.get("4397002") ?? []).map((g, i) =>
      i < 5 ? { ...g, minutes: g.minutes + 6 } : g
    );
    const cause = beneficiaryMinutesCause({
      beneficiaryId: "4397002",
      beneficiaryName: "Ayo Dosunmu",
      teamId: "16",
      injuries: bundle.injuries,
      logs: dosLogs,
    });
    expect(cause?.line).toMatch(/Ball|Edwards|DiVincenzo/);
  });

  it("cause-ends: Powell Probable removes teammate cause and adds risk", () => {
    const bundle = loadPlaybookFixture(FIXTURE, "2026-12-02");
    const hieldLogs = bundle.logsByPlayer.get("2990984") ?? [];
    const injuries = bundle.injuries.map((i) => {
      if (i.teamId !== "4" || i.playerId === "2990984") return i;
      if (i.playerId === "2595516") return { ...i, status: "Probable" as const };
      if (isOutOrDoubtful(i.status)) return { ...i, status: "Available" as const };
      return i;
    });
    const cause = beneficiaryMinutesCause({
      beneficiaryId: "2990984",
      beneficiaryName: "Buddy Hield",
      teamId: "4",
      injuries,
      logs: hieldLogs,
    });
    expect(cause?.kind).not.toBe("teammate_out");
    const risk = causeEndsRiskLine({
      injured: injuries.find((i) => i.playerId === "2595516")!,
      beneficiaryName: "Buddy Hield",
      beneficiaryLogs: hieldLogs,
      injuries,
    });
    expect(risk).toMatch(/Powell returns → Hield/);
  });

  it("MIN and MEM beneficiaries expose with/without splits", () => {
    const bundle = loadPlaybookFixture(FIXTURE, "2026-12-02");
    const lamelo = bundle.injuries.find((i) => i.playerName === "LaMelo Ball");
    const memOut = bundle.injuries.find(
      (i) => i.playerName === "Cameron Boozer" && i.status === "Out"
    );
    expect(lamelo?.teammateEffects?.length).toBeGreaterThan(0);
    const teamMap = new Map<string, string[]>();
    for (const [id, row] of bundle.logsByPlayer) {
      const inj = bundle.injuries.find((i) => i.playerId === id);
      const teamId = inj?.teamId ?? "16";
      const arr = teamMap.get(teamId) ?? [];
      arr.push(id);
      teamMap.set(teamId, arr);
    }
    const minRows = buildBeneficiaryRowsForInjury(lamelo!, {
      injuries: bundle.injuries,
      picks: bundle.picks,
      logsByPlayer: bundle.logsByPlayer,
      teamPlayerIdsByTeam: teamMap,
    });
    expect(minRows.some((r) => r.split?.without.played)).toBe(true);
    const memRows = buildBeneficiaryRowsForInjury(memOut!, {
      injuries: bundle.injuries,
      picks: bundle.picks,
      logsByPlayer: bundle.logsByPlayer,
      teamPlayerIdsByTeam: teamMap,
    });
    expect(memRows.length).toBeGreaterThan(0);
    expect(memRows[0]?.split?.with.played).toBeGreaterThan(0);
  });

  it("official report gap list for fixture + store report", () => {
    const { injuries, slate } = loadFixtureSlate();
    const officialNames = new Set(
      injuries
        .filter((i) => i.source === "NBA Official")
        .map((i) => normalizePlayerName(i.playerName))
    );
    const refined = refineInjuryOfficialFlags(injuries, slate, officialNames);
    const gaps = collectOfficialGaps(injuries, slate, officialNames);
    const md = formatOfficialGapReportMarkdown("2026-12-02", gaps, [
      "gameId wrong-slot repair via refineInjuryOfficialFlags",
      "ESPN-only long-term outs → Awaiting official report",
    ]);
    try {
      fs.mkdirSync(path.dirname(STORE_REPORT), { recursive: true });
      fs.writeFileSync(
        STORE_REPORT,
        `---\ncursor:\n  subagentId: "bc-530a4774-e4b8-5bde-95b5-ec9c14914cd8"\n---\n\n${md}\n`
      );
    } catch {
      /* CI has no Project store mount */
    }
    expect(gaps.length).toBeGreaterThanOrEqual(10);
    expect(gaps.some((g) => g.reason === "wrong_slot")).toBe(true);
    expect(
      gaps.some(
        (g) => g.reason === "not_submitted" || g.reason === "parse_gap"
      )
    ).toBe(true);
  });
});