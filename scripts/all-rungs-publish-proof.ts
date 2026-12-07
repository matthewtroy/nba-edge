/**
 * Offline proof: coverage before/after API rung ingest + Main Play / Double Up with rungs.
 * Usage: git fetch origin data && SKIP_ODDS_PULL=1 npx tsx scripts/all-rungs-publish-proof.ts [--date 2026-12-08]
 */
import fs from "fs";
import path from "path";
import { buildMultis } from "../lib/multis.js";
import { buildCoverageTable } from "../lib/pre-publish-audit.js";
import type { PickLeg, SlateGame } from "../lib/types.js";
import { unionPricingLines, apiLinesForPlayerMarket } from "../lib/api-rung-ingest.js";
import { RUNGS } from "../lib/pricing.js";

const date =
  process.argv.find((a) => a.startsWith("--date="))?.split("=")[1] ??
  process.argv[process.argv.indexOf("--date") + 1] ??
  "2026-12-08";
const root = path.join(process.cwd(), "public/data", date);

function loadJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as T;
}

function simulateBeforeIngest(picks: PickLeg[]): PickLeg[] {
  return picks.filter((p) => {
    const canonical = RUNGS[p.market === "3pm" ? "3pm" : (p.market as keyof typeof RUNGS)];
    if (!canonical) return true;
    return canonical.includes(p.line);
  });
}

function main(): void {
  const slate = loadJson<SlateGame[]>("slate.json");
  const picks = loadJson<PickLeg[]>("picks.json");
  const before = simulateBeforeIngest(picks);
  const table = buildCoverageTable(before, picks);
  const multis = buildMultis(picks, slate.length).bets;
  const mp = multis.find((m) => m.type === "mainPlay");
  const du = multis.find((m) => m.type === "doubleUp");

  console.log(`# All-rungs publish proof · ${date}`);
  console.log("");
  console.log("## Coverage before/after");
  console.log("| market | legs before | legs after | priced after |");
  console.log("|--------|-------------|------------|--------------|");
  for (const row of table) {
    console.log(
      `| ${row.market} | ${row.legsBefore} | ${row.legsAfter} | ${row.pricedAfter} |`
    );
  }

  const sample = picks.find((p) => p.bookiePrices && Object.keys(p.bookiePrices).length > 1);
  if (sample) {
    const apiLines = apiLinesForPlayerMarket(
      new Map(
        Object.entries(
          picks
            .filter((p) => p.playerId === sample.playerId && p.market === sample.market)
            .reduce<Record<string, Record<string, number>>>((acc, p) => {
              const key = `${p.playerName}|${p.market}|${p.line}`;
              if (p.bookiePrices) acc[key] = p.bookiePrices;
              return acc;
            }, {})
        )
      ),
      sample.playerName,
      sample.market as "pts"
    );
    console.log("");
    console.log(
      `Sample ${sample.playerName} ${sample.market}: union lines`,
      unionPricingLines(sample.market as "pts", apiLines).join(", ")
    );
  }

  console.log("");
  console.log("## Main Play / Double Up (all rungs @ build bookie)");
  if (mp) {
    console.log(
      `Main Play: ${mp.buildBookie ?? mp.bestBookie} $${(mp.buildBookieTotal ?? mp.bestBookieTotal ?? 0).toFixed(2)} · ${mp.legs.length} legs`
    );
    for (const id of mp.legs) {
      const leg = picks.find((p) => p.id === id);
      if (!leg) continue;
      const book = mp.buildBookie ?? mp.bestBookie ?? "";
      const price = leg.bookiePrices?.[book] ?? leg.bestPrice;
      console.log(`  · ${leg.playerName} ${leg.market} ${leg.line}+ @ ${book} $${price?.toFixed(2) ?? "—"}`);
    }
  } else {
    console.log("Main Play: not built");
  }
  if (du) {
    console.log(
      `Double Up: ${du.buildBookie ?? du.bestBookie} $${(du.buildBookieTotal ?? du.bestBookieTotal ?? 0).toFixed(2)}`
    );
  } else {
    console.log("Double Up: not built");
  }

  try {
    const audit = loadJson<{ checks: { id: string; severity: string; detail: string }[] }>(
      "pre-publish-audit.json"
    );
    console.log("");
    console.log("## Audit output (from bundle)");
    for (const c of audit.checks) {
      console.log(`- [${c.severity}] ${c.id}: ${c.detail}`);
    }
  } catch {
    console.log("");
    console.log("(no pre-publish-audit.json on disk — run slate bundle with publish intent)");
  }
}

main();