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

export function assertExistingBetsUnchanged(
  before: MultiBet[],
  after: MultiBet[],
  label: string
): void {
  if (before.length > after.length) {
    throw new Error(`fill_missing: ${label} lost bets (${before.length} → ${after.length})`);
  }
  for (let i = 0; i < before.length; i++) {
    if (JSON.stringify(before[i]) !== JSON.stringify(after[i])) {
      throw new Error(
        `fill_missing: ${label} bet[${i}] (${before[i].type}) changed — aborting to preserve card`
      );
    }
  }
}

/** One row per core type unless variant distinguishes (e.g. future multi variants). */
export function dedupeMultisByType(bets: MultiBet[]): MultiBet[] {
  const seen = new Set<MultiType>();
  const out: MultiBet[] = [];
  for (const b of bets) {
    if (CORE_TYPES.includes(b.type) && seen.has(b.type)) continue;
    if (CORE_TYPES.includes(b.type)) seen.add(b.type);
    out.push(b);
  }
  return out;
}

export function missingCoreTypes(existingBets: MultiBet[]): MultiType[] {
  const built = new Set(existingBets.map((b) => b.type));
  return CORE_TYPES.filter((t) => !built.has(t));
}

export function fillMissingMultisFromCache(input: {
  slateDir: string;
  slate: SlateGame[];
  picks: PickLeg[];
  /** Locked official-card multis — source of truth for what is already published. */
  lockedBets: MultiBet[];
  existingNotBuilt: MultiNotBuilt[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
}): FillMissingResult {
  const existingBets = dedupeMultisByType([...input.lockedBets]);
  const missingTypes = missingCoreTypes(existingBets);
  if (!missingTypes.length) {
    return {
      bets: existingBets,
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

  const existingKeys = new Set(existingBets.map(multiStableKey));
  const added: MultiBet[] = [];
  const addedTypes: MultiType[] = [];

  for (const bet of fresh.bets) {
    if (!missingTypes.includes(bet.type)) continue;
    if (existingBets.some((b) => b.type === bet.type)) continue;
    const key = multiStableKey(bet);
    if (existingKeys.has(key)) continue;
    added.push(bet);
    existingKeys.add(key);
    if (!addedTypes.includes(bet.type)) addedTypes.push(bet.type);
  }

  const mergedBets = dedupeMultisByType([...existingBets, ...added]);
  assertExistingBetsUnchanged(existingBets, mergedBets, "multis");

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
  notBuilt: MultiNotBuilt[],
  lockedPrefix?: MultiBet[]
): void {
  if (lockedPrefix) {
    assertExistingBetsUnchanged(lockedPrefix, bets.slice(0, lockedPrefix.length), "multis.json");
  }
  fs.writeFileSync(
    path.join(slateDir, "multis.json"),
    JSON.stringify({ bets, notBuilt }, null, 2)
  );
}

export function officialCardMissingTypes(card: OfficialCardFile): MultiType[] {
  return missingCoreTypes(card.multis);
}