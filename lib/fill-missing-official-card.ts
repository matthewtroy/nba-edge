import fs from "fs";
import path from "path";
import type { InjuryEntry, MetaJson, MultiBet, MultiNotBuilt, PickLeg, SlateGame } from "./types.js";
import type { OfficialCardFile } from "./official-card-time.js";
import {
  freezeOfficialLegSnapshots,
  officialCardPrimaryBookie,
} from "./official-leg-snapshot.js";
import { freezeGamesSgms } from "./games-sgm-freeze.js";
import { freezeValueSingles } from "./value-leg-track.js";
import { freezePicksTabLegs } from "./picks-tab-freeze.js";
import { officialStakeUnits } from "./pricing-config.js";
import { cardTierForLegs } from "./card-tier.js";

/** Append-only official card update after fill_missing — never re-gate or re-freeze existing multis. */
export function appendFillMissingToOfficialCard(input: {
  existing: OfficialCardFile;
  slateDir: string;
  now: Date;
  slate: SlateGame[];
  picks: PickLeg[];
  addedMultis: MultiBet[];
  notBuilt: MultiNotBuilt[];
  injuries: InjuryEntry[];
  meta: MetaJson;
}): OfficialCardFile {
  const picksById = new Map(input.picks.map((p) => [p.id, p]));
  const stampAdded = input.addedMultis.map((m) => {
    const bookie = m.bestBookie ?? officialCardPrimaryBookie(input.existing.multis);
    const legObjs = m.legs.map((id) => picksById.get(id)).filter((l): l is PickLeg => l != null);
    return {
      ...m,
      stakeUnits:
        m.stakeUnits ??
        officialStakeUnits(m.type, m.bestBookieTotal ?? m.combinedFairPrice),
      cardTier: cardTierForLegs(legObjs, bookie) ?? undefined,
    };
  });

  const priorMultis = input.existing.multis;
  for (let i = 0; i < priorMultis.length; i++) {
    const next = [...priorMultis, ...stampAdded][i];
    if (JSON.stringify(priorMultis[i]) !== JSON.stringify(next)) {
      throw new Error(
        `fill_missing: official-card multis[${i}] (${priorMultis[i].type}) would change — abort`
      );
    }
  }

  const mergedMultis = [...priorMultis, ...stampAdded];
  const newSnapshots = freezeOfficialLegSnapshots(stampAdded, picksById, input.picks);
  const legSnapshots = { ...(input.existing.legSnapshots ?? {}), ...newSnapshots };

  const filledAt = input.now.toISOString();
  const file: OfficialCardFile = {
    ...input.existing,
    multis: mergedMultis,
    notBuilt: input.notBuilt,
    legSnapshots,
    injuries: input.injuries,
    oddsLastPulled: input.meta.oddsLastPulled ?? input.existing.oddsLastPulled,
    bookie: officialCardPrimaryBookie(mergedMultis),
    filledAt,
    gamesSgms: input.existing.gamesSgms ?? freezeGamesSgms(input.slate, input.picks),
    valueSingles: input.existing.valueSingles ?? freezeValueSingles(input.picks),
    picksTabLegs:
      input.existing.picksTabLegs ??
      freezePicksTabLegs({ picks: input.picks, multis: mergedMultis }),
  };

  fs.writeFileSync(
    path.join(input.slateDir, "official-card.json"),
    JSON.stringify(file, null, 2)
  );
  return file;
}