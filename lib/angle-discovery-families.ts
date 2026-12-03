import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import { BOOKIE_DISAGREEMENT_TAG } from "./leg-rules/bookie-disagreement.js";
import { discoveryContextFamilies, opponentAbsenceFamily } from "./angle-discovery-context.js";
import { injuryOnTeam } from "./angle-discovery-injuries.js";
import { peckingVerdictForLeg } from "./pecking-order.js";
import { priceBandFamily } from "./angle-discovery-requested.js";
import { DISCOVERY_AU_BOOKMAKERS } from "./angle-discovery-price.js";
import { historyQuotePrice, type HistoryOddsQuote } from "./history-odds-quote.js";

export type AngleFamilyId = string;

function playFamily(play: PlaybookPlayId, engine: boolean): AngleFamilyId {
  if (play === "R6") return "returning_fade";
  if (play === "R7") return "opp_absence";
  if (play === "R1" || play === "R2" || play === "R3" || play === "R4") {
    return engine ? `abs_engine_${play}` : `abs_legacy_${play}`;
  }
  return `playbook_${play}`;
}

function auPrices(leg: PickLeg): number[] {
  const out: number[] = [];
  for (const [bookie, p] of Object.entries(leg.bookiePrices ?? {})) {
    if (
      !DISCOVERY_AU_BOOKMAKERS.some(
        (b) => bookie.toLowerCase().includes(b.toLowerCase()) || bookie === b
      )
    )
      continue;
    if (p >= 1.5) out.push(p);
  }
  return out;
}

export function priceTagFamilies(
  leg: PickLeg,
  impliedFromPrice: number,
  settledPrice: number
): AngleFamilyId[] {
  const out: AngleFamilyId[] = [priceBandFamily(settledPrice)];
  const prices = auPrices(leg);
  if (prices.length >= 2) {
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const med = prices.slice().sort((a, b) => a - b)[Math.floor(prices.length / 2)]!;
    if (max - min >= 0.12) out.push("price_disagreement");
    if (settledPrice >= med + 0.08) out.push("price_best_vs_consensus");
  }
  if (leg.tags.includes(BOOKIE_DISAGREEMENT_TAG) || leg.tags.includes("Bookie disagreement")) {
    out.push("price_disagreement");
  }
  if (leg.tags.includes("Value")) out.push("price_value_tag");
  if (leg.takeAt > 0 && (leg.bestPrice ?? 0) >= leg.takeAt * 0.98) out.push("price_value_tag");
  if (impliedFromPrice > 0 && leg.probability - impliedFromPrice >= 0.03) {
    out.push("line_gap_model");
  }
  return out;
}

function playsForLeg(
  leg: PickLeg,
  situationPlays: PlaybookPlayId[] | undefined,
  engineTagged: boolean
): PlaybookPlayId[] {
  const fromTag = playbookPlayFromLeg(leg);
  const set = new Set<PlaybookPlayId>();
  if (fromTag) set.add(fromTag);
  for (const p of situationPlays ?? []) set.add(p);
  if (!set.size) return [];
  if (engineTagged) {
    return [...set].filter((p) => p !== "R6" && p !== "R7");
  }
  return [...set];
}

/** One leg: shared context/price/stat plus engine + legacy absence plays. */
export function angleFamiliesForDiscoveryLegMerged(input: {
  leg: PickLeg;
  picks: PickLeg[];
  ctx: AngleFirstContext;
  impliedFromPrice: number;
  settledPrice: number;
  enginePlays?: PlaybookPlayId[];
  legacyPlays?: PlaybookPlayId[];
  slate: SlateGame[];
  slateDate: string;
  slateGameIds: Set<string>;
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  injuries: InjuryEntry[];
}): AngleFamilyId[] {
  const sharedOn = {
    leg: input.leg,
    picks: input.picks,
    ctx: input.ctx,
    engineTagged: false,
    impliedFromPrice: input.impliedFromPrice,
    settledPrice: input.settledPrice,
    situationPlays: [] as PlaybookPlayId[],
    slate: input.slate,
    slateDate: input.slateDate,
    slateGameIds: input.slateGameIds,
    logsByPlayer: input.logsByPlayer,
    injuries: input.injuries,
  };
  const out = new Set(angleFamiliesForDiscoveryLeg(sharedOn));
  for (const play of input.enginePlays ?? []) {
    if (play === "R1" || play === "R3" || play === "R4") {
      out.add(playFamily(play, true));
      out.add("volume_absence");
    }
    if (play === "R2") {
      out.add(playFamily(play, true));
      out.add("volume_role");
    }
  }
  const teamOut = injuryOnTeam(
    input.injuries,
    input.leg.team,
    input.picks,
    input.slate
  );
  if (teamOut) {
    const absPlay =
      input.leg.market === "reb"
        ? "R3"
        : input.leg.market === "ast"
          ? "R2"
          : input.leg.market === "pts"
            ? "R4"
            : "R1";
    out.add(playFamily(absPlay, true));
    out.add(playFamily(absPlay, false));
    out.add("volume_absence");
    if (input.leg.market === "ast") out.add("volume_role");
    if (input.leg.market === "pts") out.add("volume_tracking");
  }

  for (const play of input.legacyPlays ?? []) {
    if (play === "R1" || play === "R3" || play === "R4") {
      out.add(playFamily(play, false));
      out.add("volume_absence");
    }
    if (play === "R2") {
      out.add(playFamily(play, false));
      out.add("volume_role");
    }
    if (play === "R6") out.add("returning_fade");
    if (play === "R7") out.add("opp_absence");
  }
  const base = [...out].filter(
    (f) =>
      !f.startsWith("combo_") &&
      !f.startsWith("stat_") &&
      !f.startsWith("price_band_") &&
      (f.startsWith("abs_") ||
        f.startsWith("volume_") ||
        f.startsWith("context_") ||
        f.startsWith("line_gap") ||
        f.startsWith("price_") ||
        f === "opp_absence" ||
        f === "returning_fade" ||
        f === "form_hit_rate")
  );
  if (base.length >= 2) {
    const comboBase = base.slice(0, 10);
    for (let i = 0; i < comboBase.length; i++) {
      for (let j = i + 1; j < Math.min(comboBase.length, i + 3); j++) {
        const combo = [comboBase[i], comboBase[j]].sort().join("+");
        if (combo.length < 80) out.add(`combo_${combo}`);
      }
    }
    if (comboBase.length >= 3) {
      const trio = comboBase.slice(0, 3).sort().join("+");
      out.add(`combo_${trio}`);
    }
  }
  return [...out];
}

/** All angle family labels for discovery (pool legs + situation map). */
export function angleFamiliesForDiscoveryLeg(input: {
  leg: PickLeg;
  picks: PickLeg[];
  ctx: AngleFirstContext;
  engineTagged: boolean;
  impliedFromPrice: number;
  settledPrice: number;
  situationPlays?: PlaybookPlayId[];
  slate: SlateGame[];
  slateDate: string;
  slateGameIds: Set<string>;
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  injuries: InjuryEntry[];
}): AngleFamilyId[] {
  const out = new Set<AngleFamilyId>();

  for (const play of playsForLeg(input.leg, input.situationPlays, input.engineTagged)) {
    if (play === "R1" || play === "R3" || play === "R4") {
      out.add(playFamily(play, input.engineTagged));
      out.add("volume_absence");
    }
    if (play === "R2") {
      out.add(playFamily(play, input.engineTagged));
      out.add("volume_role");
    }
    if (play === "R6") out.add("returning_fade");
    if (play === "R7") out.add("opp_absence");
  }
  if (
    !input.engineTagged &&
    opponentAbsenceFamily(input.leg, input.injuries, input.leg.opponent, input.picks, input.slate)
  ) {
    out.add("opp_absence");
  }

  const pecking = peckingVerdictForLeg(
    input.leg,
    {
      picks: input.picks,
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
    },
    { leg: input.leg }
  );
  if (pecking.blocked || input.leg.tags.includes("Pecking order block")) {
    out.add("context_pecking_block");
  }

  for (const tag of discoveryContextFamilies({
    leg: input.leg,
    picks: input.picks,
    slate: input.slate,
    slateDate: input.slateDate,
    slateGameIds: input.slateGameIds,
    logsByPlayer: input.logsByPlayer,
    injuries: input.injuries,
  })) {
    out.add(tag);
  }

  const reasons = input.leg.reasons ?? [];
  for (const r of reasons) {
    const t = typeof r === "string" ? r : r.text;
    if (/pace|tempo/i.test(t)) out.add("context_pace");
    if (/tracking|fga|volume|usage|shots/i.test(t)) out.add("volume_tracking");
    if (/rank|allowing/i.test(t)) out.add("context_rank");
    if (/hit|at this line|\/\d+/i.test(t)) out.add("form_hit_rate");
  }

  for (const p of priceTagFamilies(input.leg, input.impliedFromPrice, input.settledPrice)) {
    out.add(p);
  }
  if (input.leg.returningMostlyWithout) out.add("returning_fade");

  out.add(`stat_${input.leg.market.replace(/^q1/, "q1_")}`);

  const comboBase = [...out]
    .filter(
      (f) =>
        !f.startsWith("combo_") &&
        !f.startsWith("stat_") &&
        !f.startsWith("price_band_") &&
        (f.startsWith("abs_") ||
          f.startsWith("volume_") ||
          f.startsWith("context_") ||
          f.startsWith("line_gap") ||
          f.startsWith("price_") ||
          f === "opp_absence" ||
          f === "returning_fade" ||
          f === "form_hit_rate")
    )
    .slice(0, 10);
  if (comboBase.length >= 2) {
    for (let i = 0; i < comboBase.length; i++) {
      for (let j = i + 1; j < Math.min(comboBase.length, i + 3); j++) {
        const combo = [comboBase[i], comboBase[j]].sort().join("+");
        if (combo.length < 80) out.add(`combo_${combo}`);
      }
    }
    if (comboBase.length >= 3) {
      const trio = comboBase.slice(0, 3).sort().join("+");
      out.add(`combo_${trio}`);
    }
  }
  return [...out];
}

/** @deprecated use angleFamiliesForDiscoveryLeg */
export function angleFamiliesBaseline(
  leg: PickLeg,
  impliedFromPrice: number
): AngleFamilyId[] {
  void leg;
  void impliedFromPrice;
  return [];
}

/** @deprecated use angleFamiliesForDiscoveryLeg */
export function angleFamiliesForLeg(input: {
  leg: PickLeg;
  ctx: AngleFirstContext;
  engineTagged: boolean;
  impliedFromPrice: number;
}): AngleFamilyId[] {
  return angleFamiliesForDiscoveryLeg({
    ...input,
    picks: [input.leg],
    settledPrice: 2,
    slate: [],
    slateDate: "1970-01-01",
    slateGameIds: new Set(),
    logsByPlayer: new Map(),
    injuries: [],
  });
}

/** True when family A's leg keys are a strict subset of B on the same split. */
export function isSubSliceOf(
  aKeys: Set<string>,
  bKeys: Set<string>
): boolean {
  if (aKeys.size >= bKeys.size) return false;
  for (const k of aKeys) {
    if (!bKeys.has(k)) return false;
  }
  return true;
}

export function legPoolKey(leg: PickLeg, date: string): string {
  return `${date}|${leg.id}`;
}

export function situationPlaysByPlayer(
  situations: { play: PlaybookPlayId; beneficiaryPlayerIds: string[] }[]
): Map<string, PlaybookPlayId[]> {
  const map = new Map<string, PlaybookPlayId[]>();
  for (const s of situations) {
    for (const id of s.beneficiaryPlayerIds) {
      const arr = map.get(id) ?? [];
      if (!arr.includes(s.play)) arr.push(s.play);
      map.set(id, arr);
    }
  }
  return map;
}

export function auBookSpreadFromHistory(
  leg: PickLeg,
  historyOdds: Map<string, Record<string, HistoryOddsQuote>> | null | undefined
): void {
  const key = `${leg.playerName}|${leg.market}|${leg.line}`;
  const books = historyOdds?.get(key);
  if (!books) return;
  const flat: Record<string, number> = { ...(leg.bookiePrices ?? {}) };
  for (const [bookie, q] of Object.entries(books)) {
    flat[bookie] = historyQuotePrice(q);
  }
  leg.bookiePrices = flat;
}