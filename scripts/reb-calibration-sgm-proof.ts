#!/usr/bin/env npx tsx
/**
 * Live-file proof for reb calibration + Main Play + per-game SGMs (2026-12-08).
 * Does not call Odds API or pipeline workflows.
 */
import { execFileSync, execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildPitLogsMap } from "../lib/point-in-time-audit.js";
import { applyPlaybookToPicks } from "../lib/playbook/apply.js";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules/index.js";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align.js";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk.js";
import { buildMultis } from "../lib/multis.js";
import { freezeGamesSgms } from "../lib/games-sgm-freeze.js";
import { historyLegsFromData } from "../lib/model-calibration-offline.js";
import {
  formatMarketCalibrationMarkdown,
  marketCalibrationTable,
} from "../lib/market-calibration-buckets.js";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import type { RostersFile } from "../lib/rosters-file.js";
import { resetMarketPlattCache } from "../lib/market-probability-calibrate.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLATE = "2026-12-08";
const REPORT =
  process.env.REB_CALIB_REPORT ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/reb-calibration-sgm-rules.md";

function fromData(rel: string): string {
  return execFileSync("git", ["show", `origin/data:public/data/${rel}`], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 96 * 1024 * 1024,
  });
}

function loadBundle() {
  const slate = JSON.parse(fromData(`${SLATE}/slate.json`)) as SlateGame[];
  let injuries = JSON.parse(fromData(`${SLATE}/injuries.json`)) as InjuryEntry[];
  const cache = JSON.parse(fromData("game-log-cache.json")) as GameLogCacheFile;
  const rosters = JSON.parse(fromData("rosters.json")) as RostersFile;
  injuries = alignInjuryEntriesToSlateRoster(injuries, slate, rosters);
  const logsFromCache = new Map<string, import("../lib/types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    SLATE,
    new Set(slate.map((g) => g.id))
  );
  resetMarketPlattCache();
  const picks = JSON.parse(fromData(`${SLATE}/picks.json`)) as PickLeg[];
  applyLegRules({
    picks,
    injuries,
    logsByPlayer,
    slate,
    slateDate: SLATE,
    cache,
  });
  applyPlaybookToPicks({
    picks,
    injuries,
    logsByPlayer,
    slate,
    slateDate: SLATE,
    rootDir: ROOT,
  });
  sanitizePlaybookTagsAfterRules(picks, logsByPlayer);
  applyQuestionableUsageRiskRules({ picks, injuries, logsByPlayer, cache });
  return { slate, picks, injuries, logsByPlayer };
}

function mainPlayLine(multis: ReturnType<typeof buildMultis>["bets"], picks: PickLeg[]): string {
  const main = multis.find((b) => b.type === "mainPlay");
  if (!main) return "Main Play: **not built**";
  const names = main.legs
    .map((id) => picks.find((p) => p.id === id))
    .filter(Boolean)
    .map((l) => `${l!.playerName} ${l!.market}${l!.line}+ p=${l!.probability.toFixed(2)}`);
  return `Main Play @ ${main.bestBookie} $${main.bestBookieTotal?.toFixed(2) ?? "?"}: ${names.join(" · ")}`;
}

function sgmSection(slate: SlateGame[], picks: PickLeg[]): string {
  const frozen = freezeGamesSgms(slate, picks);
  const picksById = new Map(picks.map((p) => [p.id, p]));
  const lines: string[] = ["## Per-game SGMs (Value, all bands)", ""];
  for (const game of slate) {
    const label = `${game.awayTeam.split(" ").pop()} @ ${game.homeTeam.split(" ").pop()}`;
    lines.push(`### ${label}`, "");
    for (const bet of frozen.bets.filter((b) => b.gameId === game.id && b.style === "value")) {
      const legs = bet.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
      const card = {
        game,
        legs,
        fair: bet.fair,
        takeAt: bet.takeAt,
        bestBookie: bet.bookie,
        bestTotal: bet.total,
        oddsMin: 0,
        oddsMax: 0,
      };
      lines.push(`**${bet.filter}** — ${bet.bookie} $${bet.total.toFixed(2)}`);
      for (const leg of legs) {
        lines.push(`- ${leg.playerName} ${leg.market}${leg.line}+ p=${leg.probability.toFixed(2)}`);
      }
      lines.push("");
    }
    const misses = frozen.notBuilt.filter((n) => n.gameId === game.id && n.style === "value");
    if (!frozen.bets.some((b) => b.gameId === game.id)) {
      lines.push(`_No Value SGMs built._`);
      for (const m of misses.slice(0, 3)) {
        lines.push(`- ${m.filter}: ${m.reason}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

function main() {
  const sha = execSync("git rev-parse HEAD", { cwd: ROOT, encoding: "utf8" }).trim();
  const hist = historyLegsFromData();
  const calRows = marketCalibrationTable(hist, { since: "2026-11-01" });
  const bundle = loadBundle();
  const { bets } = buildMultis(
    bundle.picks,
    bundle.slate.length,
    50,
    undefined,
    [],
    undefined,
    bundle.slate
  );

  const doc = [
    "---",
    "cursor:",
    '  subagentId: "bc-1113a941-0861-58ff-8d56-844c9ed030f0"',
    "---",
    "",
    `# Reb calibration + Main Play + SGM rules — ${SLATE}`,
    "",
    `Commit: \`${sha}\``,
    "",
    "## Calibration (settled legs since 2026-11-01)",
    "",
    formatMarketCalibrationMarkdown(calRows),
    "",
    "## Main Play (live slate replay)",
    "",
    mainPlayLine(bets, bundle.picks),
    "",
    sgmSection(bundle.slate, bundle.picks),
    "",
    "## WHERE TO LOOK",
    "",
    "| Item | Location |",
    "| --- | --- |",
    "| Calibration table | `lib/market-calibration-buckets.ts`, this report |",
    "| Reb model blend | `lib/reb-probability-blend.ts`, `lib/pricing.ts` |",
    "| Platt / market calibrate | `lib/market-probability-calibrate.ts`, `lib/market-platt-calibration.ts` |",
    "| Main Play preference | `lib/main-play-preference.ts`, `lib/multis.ts` `sortMainPlayPoolLegs` |",
    "| SGM builder rules | `lib/sgm-builder-eligibility.ts`, `lib/games-tab-sgm.ts` |",
    "| SGMs tab output | `lib/games-sgm-freeze.ts`, site Games tab after publish |",
    "",
  ].join("\n");

  fs.mkdirSync(path.dirname(REPORT), { recursive: true });
  fs.writeFileSync(REPORT, doc);
  console.log(doc);
}

main();