import fs from "fs";
import path from "path";
import { loadPlaybookFixture, applyPlaybookFixture } from "../lib/playbook-fixture-harness.js";
import { filterPlaybookPool, playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { passesFormGuard } from "../lib/form-guard.js";
import {
  qualifiesPlaybookMainLeg,
  qualifiesPlaybookOfficialLeg,
  playbookOfficialLegMeetsEdge,
  PLAYBOOK_OFFICIAL_PRICE_MIN,
  PLAYBOOK_OFFICIAL_PRICE_MAX,
} from "../lib/playbook-official-eligibility.js";
import { legPriceAtBookie } from "../lib/single-bookie.js";
import { FEED_BOOKIES } from "../lib/card-bookie.js";
import { multiHasClash } from "../lib/clash.js";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";

const FIX = path.join(import.meta.dirname, "../tests/fixtures/playbook-2026-12-02");
const STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/live-eligibility-2026-12-02.md";

function afterClash(legs: import("../lib/types.js").PickLeg[]): import("../lib/types.js").PickLeg[] {
  const out: import("../lib/types.js").PickLeg[] = [];
  for (const leg of legs) {
    if (!out.some((x) => multiHasClash([...out, leg]))) out.push(leg);
  }
  return out;
}

function main() {
  const bundle = loadPlaybookFixture(FIX, "2026-12-02");
  const picks = applyPlaybookFixture(bundle, FIX);
  const pool = filterPlaybookPool(picks.filter(passesFormGuard));

  const lines: string[] = [
    "---",
    "cursor:",
    '  subagentId: "bc-dfdde0ca-acba-5b7e-84a4-c28e713496b9"',
    "---",
    "",
    "# Live eligibility — 2026-12-02 (data `1cc6a21`)",
    "",
    "| Bookie | angle-tagged | edge gate | $1.50–3.00 | main structural | after clash |",
    "|--------|-------------:|----------:|-----------:|----------------:|------------:|",
  ];

  for (const bookie of FEED_BOOKIES) {
    const tagged = pool.filter((p) => playbookPlayFromLeg(p));
    const edge = tagged.filter((l) => playbookOfficialLegMeetsEdge(l, bookie));
    const band = edge.filter((l) => {
      const price = legPriceAtBookie(l, bookie);
      return (
        price != null &&
        price + 1e-9 >= PLAYBOOK_OFFICIAL_PRICE_MIN &&
        price <= PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9
      );
    });
    const main = band.filter((l) => qualifiesPlaybookMainLeg(l, bookie));
    const clash = afterClash(main);
    if (!tagged.length) continue;
    lines.push(
      `| ${bookie} | ${tagged.length} | ${edge.length} | ${band.length} | ${main.length} | ${clash.length} |`
    );
  }

  const ctx = buildAngleFirstContext({
    picks: pool,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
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
  lines.push("", "## Official card (fixture sim)", "");
  for (const m of built.bets) {
    lines.push(`### ${m.label}`);
    lines.push(
      `- ${m.legs.length} legs @ ${m.bestBookie ?? "?"} $${(m.bestBookieTotal ?? 0).toFixed(2)}`
    );
    for (const id of m.legs) {
      const leg = picks.find((p) => p.id === id);
      if (!leg) continue;
      lines.push(
        `  - ${leg.playerName} ${leg.market} ${leg.line}+ @ $${(leg.bestPrice ?? 0).toFixed(2)} (${playbookPlayFromLeg(leg) ?? "—"})`
      );
    }
    lines.push("");
  }
  for (const n of built.notBuilt) {
    if (["mainPlay", "doubleUp", "boostSgm", "longshot"].includes(n.type)) {
      lines.push(`- **${n.label}** not built: ${n.reason}`);
    }
  }

  lines.push("", "## Expected legs", "");
  for (const spec of [
    ["Joel Embiid", "reb", 10],
    ["Jalen Johnson", "reb", 10],
    ["Ayo Dosunmu", "pts", 20],
    ["Davion Mitchell", "pts", 15],
  ] as const) {
    const leg = picks.find(
      (p) => p.playerName === spec[0] && p.market === spec[1] && p.line === spec[2]
    );
    if (!leg) {
      lines.push(`- **${spec[0]} ${spec[1]} ${spec[2]}+**: not in fixture`);
      continue;
    }
    const play = playbookPlayFromLeg(leg);
    lines.push(
      `- **${spec[0]} ${spec[1]} ${spec[2]}+**: playbook=${play ?? "—"}, band=${
        leg.bestPrice?.toFixed(2) ?? "?"
      }, official=${qualifiesPlaybookOfficialLeg(leg)}`
    );
  }

  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  fs.writeFileSync(STORE, lines.join("\n"));
  console.log(`Wrote ${STORE}`);
}

main();