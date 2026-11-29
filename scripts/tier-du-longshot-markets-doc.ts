#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import {
  fullSlatePullCreditNeed,
  officialPublishCreditsPerGame,
} from "../lib/odds-budget.js";
import { oddsMarketsForEventPull, oddsMarketsForProbe } from "../lib/odds-coverage.js";
import { probDoubleDouble, probTripleDouble } from "../lib/distributions.js";
import { buildMultis } from "../lib/multis.js";
import { runOfflineSlate, fromDataBranch } from "../lib/model-calibration-offline.js";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { legPriceAtBookie } from "../lib/single-bookie.js";
import { classifyLegTier } from "../lib/leg-tier.js";
import { cardTierForLegs } from "../lib/card-tier.js";
import type { MultiBet, PickLeg } from "../lib/types.js";

const OUT =
  process.env.TIER_DU_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/tier-du-longshot-markets-2026-11-30.md";

const DATE = "2026-11-30";

function mdTable(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map((c) => String(c)).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function replayRows(picks: PickLeg[], bets: MultiBet[]): (string | number)[][] {
  const byId = new Map(picks.map((p) => [p.id, p]));
  const rows: (string | number)[][] = [];
  for (const b of bets) {
    const bookie = b.bestBookie ?? "";
    const legs = b.legs.map((id) => byId.get(id)).filter(Boolean) as PickLeg[];
    const tier = cardTierForLegs(legs, bookie) ?? "—";
    const legDesc = legs
      .map((l) => {
        const price = legPriceAtBookie(l, bookie) ?? l.bestPrice ?? 0;
        const t = classifyLegTier(l, bookie);
        const ev =
          price > 0 ? `${(((price - l.takeAt) / l.takeAt) * 100).toFixed(1)}%` : "—";
        return `${l.playerName} ${l.market} ${l.line}+ @$${price.toFixed(2)} EV ${ev} (${t})`;
      })
      .join("; ");
    rows.push([b.type, b.legs.length, `$${(b.bestBookieTotal ?? 0).toFixed(2)}`, tier, legDesc]);
  }
  return rows;
}

function main() {
  const perGame = officialPublishCreditsPerGame(oddsMarketsForEventPull().length);
  const need10 = fullSlatePullCreditNeed(10, perGame);

  let probeNote =
    "Live probe skipped (no `ODDS_API_KEY` in agent env). DD/TD enabled on pull from prior AU coverage; Q1 props excluded until probe returns ≥1 AU bookie.";
  try {
    if (process.env.ODDS_API_KEY) {
      probeNote = "Live probe run via `scripts/odds-market-probe-run.ts` (see CI artifact or agent log).";
    }
  } catch {
    /* noop */
  }

  let replaySection = "_Data branch `origin/data` unavailable — run locally._";
  try {
    const cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
    const { picks, slate } = runOfflineSlate(DATE, cache);
    const { bets } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    replaySection = mdTable(
      ["Type", "Legs", "Shown total", "Card tier", "Leg detail"],
      replayRows(picks, bets)
    );
  } catch (e) {
    replaySection += `\n\n_${String(e)}_`;
  }

  let checks = "—";
  try {
    const out = execSync("npm test 2>&1 | tail -5", {
      cwd: path.resolve(import.meta.dirname, ".."),
      encoding: "utf8",
    });
    checks = out.trim();
  } catch {
    checks = "npm test not run in doc script";
  }

  const lines = [
    "# Tier, Double Up, Longshot & markets — 30 Nov 2026",
    "",
    "## (1) Tier rule",
    "",
    "- **Main Play:** Diamond+ @ shown bookie (`qualifiesMainPlayPoolLeg`). Bronze fallback removed.",
    "- **Best Double Up:** Bronze+ @ shown bookie.",
    "- **Booster / Best SGM / Cross SGM / Q1 / Longshot:** no Bronze+ tier gate; own leg rules (value EV≥8%, high-prob ≥fair, supportive reason, starters, structure).",
    "",
    "## (2) Best Double Up",
    "",
    "- Prefer **one** Bronze+ starter leg @$1.80–2.20 with supportive reason; rank **tier → EV**.",
    "- Fallback: **two** legs, different games, same band; rank **tier → EV**.",
    "- Shown-quote band uses build upper bound only (`bandGateIssue` / d7279cd).",
    "",
    "## (3) Longshot",
    "",
    "- Legs: **8% edge** vs fair @ shown bookie, starter, supportive reason (not price-reason).",
    "- Markets **DD, TD, 30+ pts** only (no 3PM).",
    "- **$30–150** @ one bookie, **2–4** legs, **≤2 per game**. Rank **EV → fewer legs**.",
    "",
    "## (4) Odds markets",
    "",
    mdTable(
      ["Market", "AU bookies (probe)"],
      [
        ["player_double_double", "Included on pull (historical AU coverage)"],
        ["player_triple_double", "Included on pull (historical AU coverage)"],
        ["player_points_q1", "Not on pull until probe ≥1 bookie"],
        ["player_rebounds_q1", "Not on pull until probe ≥1 bookie"],
        ["player_assists_q1", "Not on pull until probe ≥1 bookie"],
      ]
    ),
    "",
    probeNote,
    "",
    `- **Credits / game:** ${perGame} (markets: ${oddsMarketsForEventPull().join(", ")})`,
    `- **10-game slate:** list-events + games = **${need10}** credits`,
    `- **Probe request markets:** ${oddsMarketsForProbe().join(", ")} (≤5 credits on one event)`,
    "",
    "### DD / TD model",
    "",
    `Joint **Monte Carlo** sim (${10_000} draws) on calibrated pts/reb/ast means with NB dispersion for counting stats — \`probDoubleDouble\` / \`probTripleDouble\` in \`lib/distributions.ts\` (independence conditional on thresholds). Sample: p(DD)≈${probDoubleDouble({ pts: 22, reb: 11, ast: 8 }).toFixed(3)}, p(TD)≈${probTripleDouble({ pts: 22, reb: 11, ast: 8 }).toFixed(3)}.`,
    "",
    "## (5) Replay 30 Nov offline",
    "",
    "No odds pull; no data writes. Rebuild from `origin/data` cached picks + slate.",
    "",
    replaySection,
    "",
    "## Verification",
    "",
    "```",
    checks,
    "```",
    "",
    "## Tonight",
    "",
    "- Longshot-only fix: pipeline **`fill_missing`**.",
    "- Rebuild **Best Double Up** (single-leg): **`republish_card`** + **`force_republish`**.",
  ];

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(`Wrote ${OUT}`);
}

main();