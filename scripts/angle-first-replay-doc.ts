#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { MultiBet, PickLeg } from "../lib/types.js";
import {
  buildAngleFirstContext,
  qualifiesOfficialAngleLeg,
} from "../lib/angle-first-official.js";
import { buildLegAngles } from "../lib/leg-angle.js";
import { peckingVerdictForLeg } from "../lib/pecking-order.js";
import { buildMultis } from "../lib/multis.js";
import { fromDataBranch, runOfflineSlate } from "../lib/model-calibration-offline.js";
import { PRICE_ONLY_TAG } from "../lib/angle-first-official.js";

const STORE_DOC =
  process.env.ANGLE_FIRST_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/angle-first-selection-2026-11-30.md";

const SETTLED = ["2026-11-25", "2026-11-26", "2026-11-28"];

function mdTable(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map((c) => String(c)).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function legDetail(leg: PickLeg): string {
  const angles = buildLegAngles({ leg });
  const top = angles[0]?.text ?? "—";
  const peck = peckingVerdictForLeg(leg, { picks: [leg] });
  return `${leg.playerName} ${leg.market} ${leg.line}+ @ $${(leg.bestPrice ?? 0).toFixed(2)} · ${top}${peck.blocked ? " · pecking blocked" : ""}`;
}

function multiLegs(bet: MultiBet | undefined, byId: Map<string, PickLeg>): string {
  if (!bet) return "not built";
  return bet.legs.map((id) => {
    const l = byId.get(id);
    return l ? `${l.playerName} ${l.market}${l.line}+` : id;
  }).join("; ");
}

function replayDate(date: string, cache: GameLogCacheFile, beforeMultis?: MultiBet[]) {
  const beforePicks = JSON.parse(fromDataBranch(`public/data/${date}/picks.json`)) as PickLeg[];
  const beforeMultiJson = JSON.parse(fromDataBranch(`public/data/${date}/multis.json`)) as {
    bets: MultiBet[];
  };
  const before = beforeMultiJson.bets ?? beforeMultis;
  const { picks, multis, slate } = runOfflineSlate(date, cache);
  const logsByPlayer = new Map<string, import("../lib/types.js").PlayerGameLog[]>();
  const ctx = buildAngleFirstContext({ picks, logsByPlayer });
  const angleMultis = buildMultis(picks, slate.length, 300, 0.08, [], logsByPlayer, slate, ctx);
  const byId = new Map(picks.map((p) => [p.id, p]));
  const types = ["mainPlay", "doubleUp", "booster", "boostSgm", "crossGameSgm", "q1Multi", "longshot"] as const;
  const removed: Record<string, { noAngle: number; pecking: number }> = {};
  for (const t of types) {
    const bBefore = before.find((m) => m.type === t);
    const bAfter = angleMultis.bets.find((m) => m.type === t) ?? multis.find((m) => m.type === t);
    const beforeIds = new Set(bBefore?.legs ?? []);
    const afterIds = new Set(bAfter?.legs ?? []);
    let noAngle = 0;
    let pecking = 0;
    for (const id of beforeIds) {
      if (afterIds.has(id)) continue;
      const leg = byId.get(id) ?? beforePicks.find((p) => p.id === id);
      if (!leg) continue;
      const angles = buildLegAngles({ leg });
      if (!angles.length) noAngle += 1;
      if (peckingVerdictForLeg(leg, ctx).blocked) pecking += 1;
    }
    removed[t] = { noAngle, pecking };
  }
  const priceOnly = picks.filter((p) => p.tags.includes(PRICE_ONLY_TAG)).length;
  return { picks, multis: angleMultis.bets.length ? angleMultis.bets : multis, byId, removed, priceOnly, beforeMultis: before };
}

function settledRows(cache: GameLogCacheFile): (string | number)[][] {
  const rows: (string | number)[][] = [];
  for (const date of SETTLED) {
    try {
      const history = JSON.parse(fromDataBranch("public/data/history.json")) as {
        legs: { date: string; market: string; result: string; profitUnits?: number; pickId?: string; id?: string }[];
      };
      const day = history.legs.filter((l) => l.date === date && l.result !== "void");
      const { picks } = runOfflineSlate(date, cache);
      const ctx = buildAngleFirstContext({ picks, logsByPlayer: new Map() });
      let angleHits = 0;
      let angleTotal = 0;
      let priceHits = 0;
      let priceTotal = 0;
      let angleRoi = 0;
      let priceRoi = 0;
      for (const h of day) {
        const pickId = h.pickId ?? h.id;
        const leg = picks.find((p) => p.id === pickId);
        const official = leg ? qualifiesOfficialAngleLeg(leg, ctx) : false;
        const priceOnly = leg?.tags.includes(PRICE_ONLY_TAG);
        const hit = h.result === "win";
        const profit = h.profitUnits ?? (hit ? 0.9 : -1);
        if (official) {
          angleTotal += 1;
          angleRoi += profit;
          if (hit) angleHits += 1;
        } else if (priceOnly) {
          priceTotal += 1;
          priceRoi += profit;
          if (hit) priceHits += 1;
        }
      }
      rows.push([
        date,
        angleTotal,
        angleTotal ? `${angleHits}/${angleTotal} (${((angleHits / angleTotal) * 100).toFixed(0)}%)` : "—",
        angleTotal ? angleRoi.toFixed(2) : "—",
        priceTotal,
        priceTotal ? `${priceHits}/${priceTotal}` : "—",
        priceTotal ? priceRoi.toFixed(2) : "—",
      ]);
    } catch (e) {
      rows.push([date, "—", String(e).slice(0, 40), "—", "—", "—", "—"]);
    }
  }
  return rows;
}

function main() {
  let cache: GameLogCacheFile;
  try {
    cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  } catch (e) {
    console.error("game-log-cache unavailable:", e);
    process.exit(1);
  }

  const nov30 = replayDate("2026-11-30", cache);
  const typeRows: (string | number)[][] = [];
  for (const t of ["mainPlay", "doubleUp", "booster", "boostSgm", "crossGameSgm", "q1Multi", "longshot"]) {
    const before = nov30.beforeMultis?.find((m) => m.type === t);
    const after = nov30.multis.find((m) => m.type === t);
    typeRows.push([
      t,
      multiLegs(before, nov30.byId),
      multiLegs(after, nov30.byId),
      nov30.removed[t]?.noAngle ?? 0,
      nov30.removed[t]?.pecking ?? 0,
    ]);
  }

  const body = [
    "# Angle-first official selection replay",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## 30 Nov — before / after (offline, data branch fixtures)",
    "",
    mdTable(
      ["Bet type", "Before legs", "After legs", "Removed: no angle", "Removed: pecking"],
      typeRows
    ),
    "",
    `Picks tagged **Price only**: ${nov30.priceOnly}`,
    "",
    "### Best SGM ranges (after)",
    "",
    ...nov30.multis
      .filter((m) => m.type === "boostSgm")
      .map((m) => `- ${m.summary ?? m.label}: ${multiLegs(m, nov30.byId)}`),
    "",
    "## Settled slates — angle official legs vs Price only",
    "",
    mdTable(
      ["Date", "Angle legs n", "Angle hit rate", "Angle ROI (u)", "Price-only n", "Price-only hits", "Price-only ROI (u)"],
      settledRows(cache)
    ),
    "",
    "Applies from 9:50pm Sydney publish forward.",
  ].join("\n");

  fs.mkdirSync(path.dirname(STORE_DOC), { recursive: true });
  fs.writeFileSync(STORE_DOC, body);
  console.log(`Wrote ${STORE_DOC}`);
}

main();