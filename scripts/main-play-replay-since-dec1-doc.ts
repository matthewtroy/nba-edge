/** Replay Main Play W/L since 1 Dec — writes store doc; read-only origin/data. */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { runOfflineSlate } from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { enrichLegStrengthOnPicks } from "../lib/leg-strength.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";
import type { ResultsJson } from "../lib/results-types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/main-play-replay-since-dec1-2026-12-27.md";
const FROM = "2026-12-01";
const TO = "2026-12-26";

type Mkt = "pts" | "reb" | "ast" | "3pm" | "other";

function marketOf(id: string, graded: ResultsJson["gradedLegs"]): Mkt {
  const m = graded.find((g) => g.id === id)?.market ?? "other";
  if (m === "pts" || m === "reb" || m === "ast" || m === "3pm") return m;
  return "other";
}

function bump(bag: Record<Mkt, { w: number; l: number }>, m: Mkt, r: "win" | "loss") {
  if (r === "win") bag[m].w += 1;
  else bag[m].l += 1;
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "inherit" });
  const results = JSON.parse(
    execSync("git show origin/data:public/data/results.json", {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  ) as ResultsJson;
  const cache = JSON.parse(
    execSync("git show origin/data:public/data/game-log-cache.json", {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  ) as GameLogCacheFile;

  const dates = [
    ...new Set(
      results.official.bets
        .map((b) => b.slateDate)
        .filter((d) => d >= FROM && d <= TO)
    ),
  ].sort();

  const emptyMkt = (): Record<Mkt, { w: number; l: number }> => ({
    pts: { w: 0, l: 0 },
    reb: { w: 0, l: 0 },
    ast: { w: 0, l: 0 },
    "3pm": { w: 0, l: 0 },
    other: { w: 0, l: 0 },
  });
  const pubByMkt = emptyMkt();
  const newByMkt = emptyMkt();
  let pubMp = { w: 0, l: 0 };
  let newMp = { w: 0, l: 0 };
  let slatesReplayed = 0;

  for (const date of dates) {
    const graded = results.gradedLegs.filter((g) => g.slateDate === date);
    if (!graded.length) continue;
    for (const bet of results.official.bets.filter(
      (b) => b.slateDate === date && b.type === "mainPlay" && b.result
    )) {
      for (const id of bet.legs) {
        const g = graded.find((x) => x.id === id);
        if (!g || (g.result !== "win" && g.result !== "loss")) continue;
        bump(pubByMkt, marketOf(id, graded), g.result);
      }
      if (bet.result === "won") pubMp.w += 1;
      else if (bet.result === "lost") pubMp.l += 1;
    }

    try {
      const { picks, slate, injuries, logsByPlayer } = runOfflineSlate(date, cache, {});
      const ctx = buildAngleFirstContext({ picks, injuries, logsByPlayer });
      enrichLegStrengthOnPicks({ picks, injuries, logsByPlayer, ctx, slateDate: date });
      const built = buildMultis(
        ensureSupportivePicks(picks),
        slate.length,
        300,
        0.08,
        [],
        logsByPlayer,
        slate,
        ctx
      );
      const main = built.bets.find((b) => b.type === "mainPlay");
      if (!main) continue;
      slatesReplayed += 1;
      const outcomes: ("win" | "loss")[] = [];
      for (const id of main.legs) {
        const g = graded.find((x) => x.id === id);
        if (!g || (g.result !== "win" && g.result !== "loss")) continue;
        bump(newByMkt, marketOf(id, graded), g.result);
        outcomes.push(g.result);
      }
      if (!outcomes.length) continue;
      if (outcomes.includes("loss")) newMp.l += 1;
      else if (outcomes.every((r) => r === "win")) newMp.w += 1;
    } catch {
      // skip dates without offline bundle
    }
  }

  const lines = [
    "# Main Play replay since 1 Dec 2026",
    "",
    `Slates in window: **${dates.length}** · offline rebuild: **${slatesReplayed}**`,
    "",
    "## Published Main Play",
    `- Multis: **${pubMp.w}W / ${pubMp.l}L**`,
    `- Legs: pts ${pubByMkt.pts.w}W/${pubByMkt.pts.l}L · reb ${pubByMkt.reb.w}W/${pubByMkt.reb.l}L · ast ${pubByMkt.ast.w}W/${pubByMkt.ast.l}L · 3pm ${pubByMkt["3pm"].w}W/${pubByMkt["3pm"].l}L`,
    "",
    "## Rebuilt (step-4 builder)",
    `- Multis: **${newMp.w}W / ${newMp.l}L**`,
    `- Legs: pts ${newByMkt.pts.w}W/${newByMkt.pts.l}L · reb ${newByMkt.reb.w}W/${newByMkt.reb.l}L · ast ${newByMkt.ast.w}W/${newByMkt.ast.l}L · 3pm ${newByMkt["3pm"].w}W/${newByMkt["3pm"].l}L`,
  ];
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(lines.join("\n"));
}

main();