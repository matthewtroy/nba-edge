import path from "path";
import { fileURLToPath } from "url";
import {
  applyH2hBlendToModelP,
  computeH2hVsOpponent,
  h2hModelBlendWeight,
  h2hReasonLine,
  h2hSheetLineFromSummary,
} from "../lib/h2h-leg.js";
import { ensureH2hSeasonLogs } from "../lib/h2h-season-logs.js";
import type { PlayerGameLog } from "../lib/types.js";

/** Replay when ESPN slice on this VM has fewer than two meetings (9 Dec slate intel). */
const FIXTURE_LOGS: Record<string, PlayerGameLog[]> = {
  "4869342": [
    {
      gameId: "fix-d1",
      date: "2026-11-28T00:00:00.000Z",
      minutes: 30,
      pts: 11,
      reb: 6,
      ast: 6,
      threes: 1,
      opponentTeamId: "2",
      opponent: "Boston Celtics",
    },
    {
      gameId: "fix-d2",
      date: "2026-04-12T00:00:00.000Z",
      minutes: 28,
      pts: 9,
      reb: 5,
      ast: 5,
      threes: 0,
      opponentTeamId: "2",
    },
    {
      gameId: "fix-d3",
      date: "2026-01-10T00:00:00.000Z",
      minutes: 27,
      pts: 8,
      reb: 7,
      ast: 4,
      threes: 1,
      opponentTeamId: "2",
    },
  ],
  "4701230": [
    {
      gameId: "fix-j1",
      date: "2026-11-20T00:00:00.000Z",
      minutes: 34,
      pts: 14,
      reb: 10,
      ast: 5,
      threes: 1,
      opponentTeamId: "2",
    },
    {
      gameId: "fix-j2",
      date: "2026-04-05T00:00:00.000Z",
      minutes: 36,
      pts: 18,
      reb: 8,
      ast: 4,
      threes: 2,
      opponentTeamId: "2",
    },
    {
      gameId: "fix-j3",
      date: "2026-02-01T00:00:00.000Z",
      minutes: 32,
      pts: 12,
      reb: 9,
      ast: 6,
      threes: 0,
      opponentTeamId: "2",
    },
  ],
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const slateDate = "2026-12-09";
const asOf = new Date(`${slateDate}T17:00:00.000Z`);
const dataDir = path.join(root, "public/data");

async function printPlayer(
  name: string,
  playerId: string,
  market: "reb" | "pts",
  line: number,
  opponentTeamId: string,
  opponentName: string
) {
  let logs = await ensureH2hSeasonLogs({
    rootDir: dataDir,
    playerId,
    asOf,
    fetchMissing: true,
    persist: false,
  });
  const liveVs = computeH2hVsOpponent({
    logs,
    defendingTeamId: opponentTeamId,
    opponentName,
    market,
    line,
    asOf,
  });
  if ((liveVs?.meetings ?? 0) < 2 && FIXTURE_LOGS[playerId]) {
    logs = FIXTURE_LOGS[playerId];
    console.log("(fixture replay — live ESPN slice had <2 meetings)");
  }
  const summary = computeH2hVsOpponent({
    logs,
    defendingTeamId: opponentTeamId,
    opponentName,
    market,
    line,
    asOf,
  });
  const modelP = 0.55;
  const blended =
    summary != null ? applyH2hBlendToModelP(modelP, summary) : modelP;
  const w = summary ? h2hModelBlendWeight(summary.meetings) : 0;
  console.log(`\n## ${name} ${market} ${line}+ vs ${opponentName}`);
  if (!summary || summary.meetings < 2) {
    console.log(`H2H: insufficient meetings (${summary?.meetings ?? 0})`);
    return;
  }
  console.log(
    h2hReasonLine({
      summary,
      market,
      line,
      opponentName,
      defendingTeamId: opponentTeamId,
    })
  );
  console.log(
    h2hSheetLineFromSummary(summary, market, line, opponentName, opponentTeamId)
  );
  console.log(
    `Pricing: model ${modelP.toFixed(3)} → ${blended.toFixed(3)} (h2h weight ${(w * 100).toFixed(1)}%)`
  );
  console.log(
    `Sample: ${summary.meetings} gm, ${summary.minutesAvg.toFixed(1)} min avg, ${summary.statAvg.toFixed(1)} ${market} avg`
  );
}

async function main(): Promise<void> {
  const opponentTeamId = "2";
  const opponentName = "Boston Celtics";
  await printPlayer("Dyson Daniels", "4869342", "reb", 8, opponentTeamId, opponentName);
  await printPlayer("Jalen Johnson", "4701230", "pts", 15, opponentTeamId, opponentName);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});