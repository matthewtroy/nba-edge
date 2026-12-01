import fs from "fs";
import path from "path";
import type { InjuryEntry, MetaJson, MultiBet, MultiNotBuilt, PickLeg, SlateGame } from "./types.js";
import { writeOfficialCard } from "./official-card.js";
import { detectPlaybookSituations } from "./playbook/detect.js";
import type { PlayerGameLog } from "./types.js";
import {
  DRAFT_CARD_FILE,
  DRAFT_PLAYBOOK_FILE,
  type DraftCardFile,
  type DraftPlaybookFile,
} from "./draft-card-file.js";
import { mergeScoutPullPrices, loadScoutPriceTrack } from "./scout-price-track.js";

export function writeDraftCardBundle(
  outDir: string,
  input: {
    now: Date;
    slate: SlateGame[];
    multis: MultiBet[];
    notBuilt: MultiNotBuilt[];
    injuries: InjuryEntry[];
    meta: MetaJson;
    picks: PickLeg[];
    logsByPlayer?: Map<string, PlayerGameLog[]>;
  }
): { draft: DraftCardFile; playbook: DraftPlaybookFile } {
  const scoutedAt = input.now.toISOString();
  const scratch = path.join(outDir, ".draft-scratch");
  fs.mkdirSync(scratch, { recursive: true });
  const officialShape = writeOfficialCard(scratch, {
    now: input.now,
    slate: input.slate,
    multis: input.multis,
    notBuilt: input.notBuilt,
    injuries: input.injuries,
    meta: input.meta,
    picks: input.picks,
  });
  try {
    fs.unlinkSync(path.join(scratch, "official-card.json"));
    fs.rmdirSync(scratch);
  } catch {
    /* scratch cleanup best-effort */
  }
  const draft: DraftCardFile = {
    ...officialShape,
    draft: true,
    scoutedAt,
    publishedAt: undefined,
    lockedAt: scoutedAt,
  };
  fs.writeFileSync(path.join(outDir, DRAFT_CARD_FILE), JSON.stringify(draft, null, 2));

  const situations = detectPlaybookSituations({
    injuries: input.injuries,
    picks: input.picks,
    slate: input.slate,
    logsByPlayer: input.logsByPlayer ?? new Map(),
  });
  const playbook: DraftPlaybookFile = {
    version: 1,
    scoutedAt,
    situations,
  };
  fs.writeFileSync(path.join(outDir, DRAFT_PLAYBOOK_FILE), JSON.stringify(playbook, null, 2));

  const tipDate = draft.slateDate;
  const track = mergeScoutPullPrices(
    loadScoutPriceTrack(outDir),
    tipDate,
    input.picks,
    input.now
  );
  fs.writeFileSync(
    path.join(outDir, "scout-price-track.json"),
    JSON.stringify(track, null, 2)
  );

  return { draft, playbook };
}