#!/usr/bin/env tsx
/** Print leg tier counts and official bet card tiers for a cached slate folder. */
import fs from "fs";
import path from "path";
import type { OfficialCardFile } from "../lib/official-card-time.js";
import { pickLegFromSnapshot } from "../lib/official-leg-snapshot.js";
import { LEG_TIER_LABEL } from "../lib/leg-tier.js";
import { CARD_TIER_LABEL } from "../lib/card-tier.js";
import { classifyLegTier } from "../lib/leg-tier.js";
import { cardTierForLegs } from "../lib/card-tier.js";

const date = process.argv[2] ?? "2026-11-28";
const cardPath = process.argv[3] ?? path.join("public/data", date, "official-card.json");
const raw = fs.readFileSync(cardPath, "utf8");
const card = JSON.parse(raw) as OfficialCardFile;
const snaps = card.legSnapshots ?? {};

const tierCounts: Record<string, number> = {};
for (const snap of Object.values(snaps)) {
  const leg = pickLegFromSnapshot(snap);
  const tier = snap.legTier ?? classifyLegTier(leg, snap.publishedBookie);
  if (tier === "none") continue;
  tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
}

console.log(`Tier report · ${date} · ${cardPath}`);
console.log("Leg counts by tier:");
for (const [tier, n] of Object.entries(tierCounts).sort()) {
  console.log(`  ${LEG_TIER_LABEL[tier as keyof typeof LEG_TIER_LABEL]}: ${n}`);
}

for (const multi of card.multis) {
  const legObjs = multi.legs
    .map((id) => (snaps[id] ? pickLegFromSnapshot(snaps[id]) : null))
    .filter((l): l is NonNullable<typeof l> => l != null);
  const tier =
    multi.cardTier ??
    cardTierForLegs(legObjs, multi.bestBookie ?? card.bookie ?? "");
  const legs = multi.legs.map((id) => snaps[id]?.playerName ?? id).join(", ");
  console.log(
    `Bet ${multi.label}: ${multi.legs.length} legs · ${tier ? CARD_TIER_LABEL[tier] : "—"} · ${legs}`
  );
}

const main = card.multis.find((m) => m.type === "mainPlay");
if (main) {
  const legObjs = main.legs
    .map((id) => (snaps[id] ? pickLegFromSnapshot(snaps[id]) : null))
    .filter((l): l is NonNullable<typeof l> => l != null);
  const tier =
    main.cardTier ?? cardTierForLegs(legObjs, main.bestBookie ?? card.bookie ?? "");
  console.log(
    `Main Play choice: ${main.bestBookie ?? "?"} $${main.bestBookieTotal?.toFixed(2) ?? "?"} · card ${tier ? CARD_TIER_LABEL[tier] : "—"}`
  );
}