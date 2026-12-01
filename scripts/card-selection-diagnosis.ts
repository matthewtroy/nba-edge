import fs from "fs";
import path from "path";
import { loadPlaybookFixture, applyPlaybookFixture } from "../lib/playbook-fixture-harness.js";
import { filterPlaybookPool } from "../lib/playbook/apply.js";
import { passesFormGuard } from "../lib/form-guard.js";
import { classifyLegTier } from "../lib/leg-tier.js";
import { playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import {
  qualifiesMainPlayPoolLeg,
  mainPlayQualifiersOk,
} from "../lib/main-play-eligibility.js";
import { qualifiesPlaybookMainLeg, qualifiesPlaybookOfficialLeg } from "../lib/playbook-official-eligibility.js";

const STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/card-selection-diagnosis-2026-12-02.md";
const FIX = path.join(import.meta.dirname, "../tests/fixtures/playbook-2026-12-02");
const SLATE = "2026-12-02";

function pricedCount(picks: import("../lib/types.js").PickLeg[]): number {
  return picks.filter((p) => p.bestPrice != null && p.bestPrice > 1).length;
}

function tierCounts(picks: import("../lib/types.js").PickLeg[]) {
  let diamond = 0;
  let bronzePlus = 0;
  for (const p of picks) {
    const t = classifyLegTier(p, p.bestBookie);
    if (t === "diamond") diamond++;
    if (t !== "none") bronzePlus++;
  }
  return { diamond, bronzePlus };
}

function main() {
  const bundle = loadPlaybookFixture(FIX, SLATE);
  const tagged = applyPlaybookFixture(bundle, FIX);
  const pool = filterPlaybookPool(tagged.filter(passesFormGuard));
  const ctx = buildAngleFirstContext({
    picks: pool,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });

  const legacyDiamond = pool.filter((l) => qualifiesMainPlayPoolLeg(l, l.bestBookie ?? undefined));
  const legacyStructural = pool.filter((l) => mainPlayQualifiersOk(l));
  const playbookMain = pool.filter((l) => qualifiesPlaybookMainLeg(l));
  const playbookOfficial = pool.filter((l) => qualifiesPlaybookOfficialLeg(l));

  const built = buildMultis(
    pool,
    bundle.slate.length,
    300,
    0.08,
    [],
    bundle.logsByPlayer,
    bundle.slate,
    ctx
  );

  const r1Legs = tagged.filter((p) => playbookPlayFromLeg(p) === "R1");

  const tiers = tierCounts(tagged);

  const rows: string[] = [
    "---",
    "cursor:",
    '  subagentId: "bc-d14d3bd7-05ad-5443-a2a8-bf2a86a5b245"',
    "---",
    "",
    `# Official card selection diagnosis — ${SLATE}`,
    "",
    "Fixture: `tests/fixtures/playbook-2026-12-02` (data snapshot **6127081**, not `public/data` on main).",
    "",
    "## Counts",
    "",
    `| Metric | Value |`,
    `|--------|------:|`,
    `| Total pick rungs | ${tagged.length} |`,
    `| Priced (bestPrice>1) | ${pricedCount(tagged)} |`,
    `| Playbook-tagged (after rules) | ${pool.length} form-guard pool / ${tagged.filter((p) => playbookPlayFromLeg(p)).length} all |`,
    `| Diamond tier legs | ${tiers.diamond} |`,
    `| Bronze+ tier legs | ${tiers.bronzePlus} |`,
    `| Legacy Main Play pool (Diamond+ qualifiers) | ${legacyDiamond.length} |`,
    `| Legacy Main structural (no tier) | ${legacyStructural.length} |`,
    `| Playbook official leg pool ($1.50–$3, break-even @ fair) | ${playbookOfficial.length} |`,
    `| Playbook Main Play structural pool | ${playbookMain.length} |`,
    `| R1-tagged legs (audit) | ${r1Legs.length} |`,
    "",
    "## Republished card (data 6127081) — what emptied each type",
    "",
    "| Card type | Published | Blocking rule (old policy) |",
    "|-----------|-----------|------------------------------|",
    "| **Main Play** | Empty | Only **0** legs meet **Diamond+** main rules (need 2–4) |",
    "| **Booster** | Empty | Needs a Main Play first |",
    "| **Best Double Up** | 1 leg | Built (Buddy Hield pts 15 @ PointsBet $2.20) — not tier-gated |",
    "| **Best SGM** | Empty | No tab SGM candidate at 1.5–4 (Value + High probability) |",
    "| **Cross-Game SGM** | Empty | Fewer than 8 games @ one bookie (8-game slate requirement) |",
    "| **Longshot** | Empty | Combo band **$30–150** (no $2–$5 leg band) |",
    "| **Q1 Multi** | Empty | 0 games with Q1 fair ≥1.30 |",
    "",
    "**Headline gate:** **Diamond+ tier exclusion** on Main Play after live playbook pool filter — 312 tagged legs but **0** Diamond+ pass `qualifiesMainPlayPoolLeg`, so the card collapsed to Double Up only.",
    "",
    "## New policy simulation (this branch)",
    "",
    built.bets
      .map(
        (m) =>
          `- **${m.label}**: ${m.legs.length} leg(s) @ ${m.bestBookie ?? "?"} $${(m.bestBookieTotal ?? 0).toFixed(2)}`
      )
      .join("\n") || "_No bets built_",
    "",
    "### notBuilt",
    "",
    ...built.notBuilt.map((n) => `- **${n.label}**: ${n.reason}`),
    "",
    "## R1 audit",
    "",
    r1Legs.length
      ? r1Legs
          .slice(0, 20)
          .map(
            (p) =>
              `- ${p.playerName} ${p.market} ${p.line}: ${p.reasonLine ?? "(no headline)"}`
          )
          .join("\n")
      : "_No R1 tags after detect/apply fix._",
    "",
    "## Joel Embiid pts 10",
    "",
    (() => {
      const emb = tagged.find(
        (p) => p.playerName === "Joel Embiid" && p.market === "pts" && p.line === 10
      );
      if (!emb) return "_Not in fixture._";
      return `- Tag: **${playbookPlayFromLeg(emb) ?? "untagged"}** — headline: ${emb.reasonLine ?? ""}`;
    })(),
    "",
    "## WHERE TO LOOK",
    "",
    "- `lib/playbook-official-eligibility.ts` — playbook official leg pool, sort, bands",
    "- `lib/multis.ts` — Main / DU / Longshot builders when pool is playbook-only",
    "- `lib/multi-gate.ts` — publish gates aligned with playbook policy",
    "- `lib/playbook/detect.ts` — redistribution / R1 detection",
    "- `lib/playbook/play-priority.ts` — play precedence (fixes cross-play bleed)",
    "- `scripts/model-engine.ts` — `filterPlaybookPool` before `buildMultis`",
  ].flat();

  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  fs.writeFileSync(STORE, rows.join("\n"));
  console.log(`Wrote ${STORE}`);
}

main();