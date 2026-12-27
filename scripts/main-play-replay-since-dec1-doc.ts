/**
 * Replay Main Play W/L since 1 Dec on stored data (origin/data).
 * Published = prior builder (official.*). Rebuilt = step-4 builder on stored picks.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import { fromDataBranch } from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { enrichLegStrengthOnPicks } from "../lib/leg-strength.js";
import { ensureSupportivePicks } from "../tests/helpers/supportive-picks.js";
import { playbookLogsByPlayer } from "../lib/point-in-time-audit.js";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import type { ResultsJson } from "../lib/results-types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/main-play-replay-since-dec1-2026-12-27.md";
const FROM = "2026-12-01";
const TO = "2026-12-26";
const RECORD_FROM = "2026-12-06";

type Mkt = "pts" | "reb" | "ast" | "3pm" | "other";

function tryBranch<T>(rel: string): T | null {
  try {
    return JSON.parse(fromDataBranch(rel)) as T;
  } catch {
    return null;
  }
}

function emptyMkt(): Record<Mkt, { w: number; l: number }> {
  return {
    pts: { w: 0, l: 0 },
    reb: { w: 0, l: 0 },
    ast: { w: 0, l: 0 },
    "3pm": { w: 0, l: 0 },
    other: { w: 0, l: 0 },
  };
}

function bump(bag: Record<Mkt, { w: number; l: number }>, m: Mkt, r: "win" | "loss") {
  if (r === "win") bag[m].w += 1;
  else bag[m].l += 1;
}

function marketKey(market: string): Mkt {
  if (market === "pts" || market === "reb" || market === "ast" || market === "3pm") return market;
  return "other";
}

function loadStoredSlate(date: string, cache: GameLogCacheFile) {
  const slate = tryBranch<SlateGame[]>(`public/data/${date}/slate.json`);
  const picks = tryBranch<PickLeg[]>(`public/data/${date}/picks.json`);
  if (!slate?.length || !picks?.length) return null;
  const injuries =
    tryBranch<InjuryEntry[]>(`public/data/history/${date}/injuries.json`) ??
    tryBranch<InjuryEntry[]>(`public/data/${date}/injuries.json`) ??
    [];
  const slateGameIds = new Set(slate.map((g) => g.id));
  const logsByPlayer = playbookLogsByPlayer({ cache, slateDate: date, slateGameIds });
  return { slate, picks, injuries, logsByPlayer };
}

function main() {
  execSync("git fetch origin data", { cwd: ROOT, stdio: "pipe" });
  const results = JSON.parse(fromDataBranch("public/data/results.json")) as ResultsJson;
  const history = JSON.parse(fromDataBranch("public/data/history.json")) as {
    legs: { id: string; date: string; market: string; result?: string }[];
  };
  const cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;

  const gradeById = new Map<string, { market: string; result: "win" | "loss" }>();
  for (const leg of history.legs) {
    if (leg.date < FROM || leg.date > TO) continue;
    const r =
      leg.result === "hit" || leg.result === "win"
        ? "win"
        : leg.result === "miss" || leg.result === "loss"
          ? "loss"
          : null;
    if (!r) continue;
    gradeById.set(leg.id, { market: leg.market, result: r });
  }

  const slateDates = [
    ...new Set(
      results.official.bets
        .map((b) => b.slateDate)
        .filter((d) => d >= FROM && d <= TO)
    ),
  ].sort();

  const pubByMkt = emptyMkt();
  const newByMkt = emptyMkt();
  let pubMp = { w: 0, l: 0, n: 0 };
  let newMp = { w: 0, l: 0, n: 0 };
  let pubLegCount = 0;
  let newLegCount = 0;
  let slatesWithStoredPicks = 0;
  let slatesRebuiltMain = 0;

  for (const leg of results.official.legs ?? []) {
    if (leg.betType !== "mainPlay") continue;
    if (leg.slateDate < FROM || leg.slateDate > TO) continue;
    if (leg.result !== "won" && leg.result !== "lost") continue;
    pubLegCount += 1;
    bump(pubByMkt, marketKey(leg.market), leg.result === "won" ? "win" : "loss");
  }

  for (const bet of results.official.bets) {
    if (bet.betType !== "mainPlay") continue;
    if (bet.slateDate < FROM || bet.slateDate > TO) continue;
    if (bet.recordSystem === "earlier-system") continue;
    if (bet.slateDate < RECORD_FROM) continue;
    if (bet.result !== "won" && bet.result !== "lost") continue;
    pubMp.n += 1;
    if (bet.result === "won") pubMp.w += 1;
    else pubMp.l += 1;
  }

  for (const date of slateDates) {
    const stored = loadStoredSlate(date, cache);
    if (!stored) continue;
    slatesWithStoredPicks += 1;
    const { slate, picks, injuries, logsByPlayer } = stored;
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
    slatesRebuiltMain += 1;
    newMp.n += 1;
    const outcomes: ("win" | "loss")[] = [];
    for (const id of main.legs) {
      const g = gradeById.get(id);
      if (!g) continue;
      newLegCount += 1;
      bump(newByMkt, marketKey(g.market), g.result);
      outcomes.push(g.result);
    }
    if (outcomes.length < main.legs.length) {
      newMp.n -= 1;
      continue;
    }
    if (outcomes.includes("loss")) newMp.l += 1;
    else if (outcomes.every((r) => r === "win")) newMp.w += 1;
  }

  const lines = [
    "# Main Play replay since 1 Dec 2026",
    "",
    `Date window: **${FROM}** – **${TO}**`,
    `Slate dates in results (any official bet): **${slateDates.length}**`,
    `Slate dates with stored \`picks.json\` on data branch: **${slatesWithStoredPicks}**`,
    `Slate dates where step-4 builder produces Main Play: **${slatesRebuiltMain}**`,
    "",
    "## Published Main Play (**prior** builder)",
    `Source: \`results.json\` → \`official.legs\` / \`official.bets\` (betType \`mainPlay\`).`,
    "",
    `- **Main Play multis** (from **${RECORD_FROM}**, current record system only): **${pubMp.w}W / ${pubMp.l}L** (${pubMp.n} settled)`,
    `- **Legs** on published Main Play cards (full window): **${pubLegCount}** settled W/L`,
    `- **By market (legs):** pts **${pubByMkt.pts.w}W/${pubByMkt.pts.l}L** · reb **${pubByMkt.reb.w}W/${pubByMkt.reb.l}L** · ast **${pubByMkt.ast.w}W/${pubByMkt.ast.l}L** · 3pm **${pubByMkt["3pm"].w}W/${pubByMkt["3pm"].l}L**`,
    "",
    "## Rebuilt Main Play (**step-4** builder)",
    `Source: stored picks/slate/injuries + pit-scoped logs → \`buildMultis\`; leg results from \`history.json\`.`,
    "",
    `- **Main Play multis** (all legs graded in history): **${newMp.w}W / ${newMp.l}L** (${newMp.n} multis)`,
    `- **Legs** on rebuilt cards: **${newLegCount}**`,
    `- **By market (legs):** pts **${newByMkt.pts.w}W/${newByMkt.pts.l}L** · reb **${newByMkt.reb.w}W/${newByMkt.reb.l}L** · ast **${newByMkt.ast.w}W/${newByMkt.ast.l}L** · 3pm **${newByMkt["3pm"].w}W/${newByMkt["3pm"].l}L**`,
    "",
    "_No threshold retuning. Rebuild does not re-run full model pricing._",
  ];
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(
    JSON.stringify({
      slateDates: slateDates.length,
      slatesWithStoredPicks,
      slatesRebuiltMain,
      pubMp,
      pubByMkt,
      newMp,
      newByMkt,
      pubLegCount,
      newLegCount,
    })
  );
}

main();