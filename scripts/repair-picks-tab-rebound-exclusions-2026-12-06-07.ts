#!/usr/bin/env tsx
/**
 * Data branch: re-freeze picksTabLegs for 2026-12-06 and 2026-12-07 using fixed
 * opponent-size / angle labels; re-grade 2026-12-06 Singles (picksTab) only.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import {
  freezePicksTabLegs,
  picksTabLegRowsFromFreeze,
  aggregatePicksTabStats,
} from "../lib/picks-tab-freeze.js";
import type { OfficialCardFile } from "../lib/official-card-time.js";
import type { ResultsSlice } from "../lib/results-types.js";
import { buildResultsSlice } from "../lib/results-aggregate.js";
import {
  loadSlateRepairBundle,
  picksForPicksTabFreeze,
} from "../lib/picks-tab-repair-context.js";
import type { GradedProjectionLeg } from "../lib/graded-leg.js";
import { opponentSizeRebAudit } from "../lib/leg-rules/opponent-size.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLATES = ["2026-12-06", "2026-12-07"] as const;

restorePersistedDataFromBranch(root);

const summary: {
  dates: Record<
    string,
    {
      picksTabLegs: number;
      rebLegs: number;
      opponentSizeReb?: {
        total: number;
        tagged: number;
        legs: import("../lib/leg-rules/opponent-size.js").OpponentSizeRebEval[];
      };
    }
  >;
  dec6Record?: { won: number; lost: number };
} = { dates: {} };

for (const slateDate of SLATES) {
  const bundle = loadSlateRepairBundle(root, slateDate);
  const forFreeze = picksForPicksTabFreeze(bundle);
  const oppAudit = opponentSizeRebAudit({
    picks: forFreeze,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    injuries: bundle.injuries,
    cache: bundle.cache,
  });
  console.log(
    `opponent-size reb ${slateDate}: ${oppAudit.tagged}/${oppAudit.total}`,
    oppAudit.rows.map(
      (r) =>
        `${r.playerName} ${r.legId} vs ${r.opponent} [top2=${r.topReboundersAvailable} stiff=${r.stiffDefense} noAngle=${r.noAngleTag}]`
    )
  );
  const frozen = freezePicksTabLegs({ picks: forFreeze, multis: bundle.multis });
  const cardPath = path.join(root, "public/data", slateDate, "official-card.json");
  const card = JSON.parse(fs.readFileSync(cardPath, "utf8")) as OfficialCardFile;
  card.picksTabLegs = frozen;
  fs.writeFileSync(cardPath, `${JSON.stringify(card, null, 2)}\n`);
  summary.dates[slateDate] = {
    picksTabLegs: frozen.length,
    rebLegs: frozen.filter((f) => f.market === "reb" || f.market === "q1reb").length,
    opponentSizeReb: {
      total: oppAudit.total,
      tagged: oppAudit.tagged,
      legs: oppAudit.rows,
    },
  };
  console.log(
    `repair picksTabLegs ${slateDate}: ${frozen.length} legs (${summary.dates[slateDate].rebLegs} reb)`
  );
}

const dec6ResultsPath = path.join(root, "public/data/2026-12-06/results.json");
if (fs.existsSync(dec6ResultsPath)) {
  const prev = JSON.parse(fs.readFileSync(dec6ResultsPath, "utf8")) as ResultsSlice;
  const card = JSON.parse(
    fs.readFileSync(path.join(root, "public/data/2026-12-06/official-card.json"), "utf8")
  ) as OfficialCardFile;
  const graded = (prev.gradedLegs ?? []) as GradedProjectionLeg[];
  const rows = picksTabLegRowsFromFreeze("2026-12-06", card.picksTabLegs ?? [], graded);
  const picksTab = aggregatePicksTabStats(rows);
  const slice = buildResultsSlice({
    officialLegs: prev.official?.legs ?? [],
    officialBets: prev.official?.bets ?? [],
    valueLegRows: prev.valueLegs?.legs ?? [],
    gradedLegs: graded,
    gamesSgmBets: prev.gamesSgm?.bets,
    picksTabLegRows: rows,
  });
  fs.writeFileSync(dec6ResultsPath, `${JSON.stringify(slice, null, 2)}\n`);
  summary.dec6Record = { won: picksTab.record.won, lost: picksTab.record.lost };
  console.log(
    `repair results 2026-12-06 picksTab: W${picksTab.record.won}-L${picksTab.record.lost} (${rows.length} legs)`
  );
}

console.log(JSON.stringify(summary, null, 2));