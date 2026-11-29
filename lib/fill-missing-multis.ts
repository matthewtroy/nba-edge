import fs from "fs";
import path from "path";
import type { MultiBet, MultiNotBuilt, MultiType, PickLeg, SlateGame } from "./types.js";
import { buildMultis } from "./multis.js";
import type { OfficialCardFile } from "./official-card-time.js";

const CORE_TYPES: MultiType[] = [
  "mainPlay",
  "doubleUp",
  "booster",
  "crossGameSgm",
  "boostSgm",
  "longshot",
  "q1Multi",
];

export interface FillMissingResult {
  bets: MultiBet[];
  notBuilt: MultiNotBuilt[];
  addedTypes: MultiType[];
  preserved: boolean;
}

function multiStableKey(m: MultiBet): string {
  return `${m.type}|${m.variant ?? ""}|${m.legs.join(",")}`;
}

export function fillMissingMultisFromCache(input: {
  slateDir: string;
  slate: SlateGame[];
  picks: PickLeg[];
  existingBets: MultiBet[];
  existingNotBuilt: MultiNotBuilt[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
}): FillMissingResult {
  const builtTypes = new Set(input.existingBets.map((b) => b.type));
  const missingTypes = CORE_TYPES.filter((t) => !builtTypes.has(t));
  if (!missingTypes.length) {
    return {
      bets: input.existingBets,
      notBuilt: input.existingNotBuilt,
      addedTypes: [],
      preserved: true,
    };
  }

  const slateSize = new Set(input.slate.map((g) => g.id)).size;
  const fresh = buildMultis(
    input.picks,
    slateSize,
    300,
    undefined,
    [],
    input.logsByPlayer,
    input.slate
  );

  const existingKeys = new Set(input.existingBets.map(multiStableKey));
  const added: MultiBet[] = [];
  const addedTypes: MultiType[] = [];

  for (const bet of fresh.bets) {
    if (!missingTypes.includes(bet.type)) continue;
    const key = multiStableKey(bet);
    if (existingKeys.has(key)) continue;
    added.push(bet);
    if (!addedTypes.includes(bet.type)) addedTypes.push(bet.type);
  }

  const mergedBets = [...input.existingBets, ...added];
  const stillMissing = missingTypes.filter((t) => !mergedBets.some((b) => b.type === t));
  const freshNotByType = new Map<MultiType, MultiNotBuilt>();
  for (const n of fresh.notBuilt) {
    if (!freshNotByType.has(n.type)) freshNotByType.set(n.type, n);
  }

  let notBuilt = input.existingNotBuilt.filter((n) => !addedTypes.includes(n.type));
  for (const t of stillMissing) {
    const row = freshNotByType.get(t);
    if (row) notBuilt.push(row);
  }

  for (const prev of input.existingBets) {
    const next = mergedBets.find(
      (b) => b.type === prev.type && (b.variant ?? "") === (prev.variant ?? "")
    );
    if (next && JSON.stringify(prev) !== JSON.stringify(next)) {
      throw new Error(
        `fill_missing: existing ${prev.type} bet changed — aborting to preserve card`
      );
    }
  }

  if (added.length) {
    console.log(
      `fill_missing: added ${added.length} bet(s) types [${addedTypes.join(", ")}]`
    );
  }

  return {
    bets: mergedBets,
    notBuilt,
    addedTypes,
    preserved: true,
  };
}

export function loadMultisFile(
  slateDir: string
): { bets: MultiBet[]; notBuilt: MultiNotBuilt[] } | null {
  const p = path.join(slateDir, "multis.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as {
    bets: MultiBet[];
    notBuilt: MultiNotBuilt[];
  };
}

export function writeMultisFile(
  slateDir: string,
  bets: MultiBet[],
  notBuilt: MultiNotBuilt[]
): void {
  fs.writeFileSync(
    path.join(slateDir, "multis.json"),
    JSON.stringify({ bets, notBuilt }, null, 2)
  );
}

export function officialCardMissingTypes(
  card: OfficialCardFile,
  bets: MultiBet[]
): MultiType[] {
  const built = new Set(bets.map((b) => b.type));
  return CORE_TYPES.filter((t) => !built.has(t));
}