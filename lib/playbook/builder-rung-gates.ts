import type { InjuryEntry, PickLeg, PlayerGameLog } from "../types.js";
import { coalescePts } from "../types.js";
import { absenceSamples } from "../absence-angle-engine.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { edgeFairPrice } from "../leg-edge-fair.js";
import { legPriceAtBookie } from "../single-bookie.js";
import { playerLastName } from "../player-last-name.js";
import {
  absenceSampleHitRateAtLine,
  meetsAbsenceSampleHitRate,
} from "./absence-sample-hit.js";
import {
  mainPlayAbsenceLiftFromLeg,
  parseAbsenceStatSample,
} from "../main-play-angle-lift.js";
import { playbookAbsencePlay } from "../playbook-official-eligibility.js";
import { canonicalizeAbsenceHeadline } from "../absence-headline.js";
import { siblingRungs } from "../leg-rungs.js";
import type { CatalogMarketIndex } from "../catalog-index.js";
import { asBookieLeg } from "../bookie-edge-pool.js";
import {
  mainPlayAngleLegPriceOk,
  PLAYBOOK_OFFICIAL_PRICE_MAX,
  PLAYBOOK_OFFICIAL_PRICE_MIN,
  qualifiesPlaybookMainLeg,
  qualifiesPlaybookMainStructural,
} from "../playbook-official-eligibility.js";
import { isQualifyingMainPlayAngleLeg } from "../main-play-angle-lift.js";
import { mainPlayAngleRankKey } from "../main-play-angle-lift.js";
import { compareMainPlayPreference } from "../main-play-preference.js";
import { CARD_PUBLISHED_MIN_FAIR_MULTIPLIER } from "../card-published-price-floor.js";
import { mainPlayL10Within10pp } from "../main-play-eligibility.js";
import {
  legPassesNearLineCardRungLimit,
  type NearLineCardRungPolicy,
} from "./near-line-card-rung-limits.js";

const PRICE_VS_FAIR_MIN = CARD_PUBLISHED_MIN_FAIR_MULTIPLIER;
/** Same floor as `MIN_LEG_FAIR` in multis / multi-gate — legs must pass before pick. */
export const BUILDER_MIN_LEG_FAIR = 1.3;
const COLD_LINE_FRACTION = 0.75;
const CORE_MARKETS = new Set(["pts", "reb", "ast", "3pm"]);

export type BuilderRungContext = {
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
};

function statValue(g: PlayerGameLog, market: PickLeg["market"]): number {
  if (market === "3pm") return g.threes ?? 0;
  if (market === "pts") return coalescePts(g.pts);
  if (market === "reb" || market === "ast") return g[market];
  return 0;
}

function absenceAvgFromLeg(leg: PickLeg): number | null {
  const lift = mainPlayAbsenceLiftFromLeg(leg);
  if (!lift) return null;
  return lift.without;
}

function triggeringWithoutGames(
  leg: PickLeg,
  ctx: BuilderRungContext
): { games: PlayerGameLog[]; absentLabel: string } | null {
  if (!ctx.injuries?.length || !ctx.logsByPlayer) return null;
  const logs = ctx.logsByPlayer.get(leg.playerId) ?? [];
  if (!logs.length) return null;
  const outs = ctx.injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      i.playerId &&
      (i.teamName === leg.team || i.teamId === leg.team)
  );
  const headline = leg.reasons?.map((r) => r.text).find((t) => /out/i.test(t)) ?? leg.reasonLine ?? "";
  const absentFromText = canonicalizeAbsenceHeadline(headline).match(/^(.+?) out →/i)?.[1];
  let best: { games: PlayerGameLog[]; absentLabel: string; n: number } | null = null;
  for (const inj of outs) {
    if (absentFromText && !headline.includes(inj.playerName) && absentFromText !== playerLastName(inj.playerName)) {
      continue;
    }
    const samples = absenceSamples(logs, inj.playerId!, ctx.logsByPlayer);
    const without = samples?.without ?? [];
    if (!without.length) continue;
    const n = without.length;
    if (!best || n > best.n) {
      best = { games: without, absentLabel: playerLastName(inj.playerName), n };
    }
  }
  return best ? { games: best.games, absentLabel: best.absentLabel } : null;
}

function coldWithoutSampleNote(leg: PickLeg, ctx: BuilderRungContext): string | null {
  const sample = triggeringWithoutGames(leg, ctx);
  if (!sample || sample.games.length < 2) return null;
  const sorted = [...sample.games].sort((a, b) => b.date.localeCompare(a.date));
  const last2 = sorted.slice(0, 2);
  const floor = leg.line * COLD_LINE_FRACTION;
  if (!last2.every((g) => statValue(g, leg.market) + 1e-9 < floor)) return null;
  const vals = last2.map((g) => Math.round(statValue(g, leg.market)));
  const unit =
    leg.market === "pts"
      ? "pts"
      : leg.market === "reb"
        ? "reb"
        : leg.market === "ast"
          ? "ast"
          : "3pm";
  return `Cold: last 2 without ${sample.absentLabel} – ${vals.join(", ")} ${unit}`;
}

function appendColdAdminNote(leg: PickLeg, note: string): void {
  const notes = leg.adminNotes ?? [];
  if (notes.includes(note)) return;
  leg.adminNotes = [...notes, note];
}

export function priceMoreThan10PctUnderFair(leg: PickLeg, bookie?: string): boolean {
  const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
  if (price == null || price <= 1) return false;
  const fair = edgeFairPrice(leg);
  if (fair <= 1) return false;
  return price + 1e-9 < fair * PRICE_VS_FAIR_MIN;
}

export function lineAboveAbsenceSampleAvg(leg: PickLeg): boolean {
  const avg = absenceAvgFromLeg(leg);
  if (avg == null) return false;
  return leg.line > avg + 1e-9;
}

export function legMeetsBuilderFairFloor(leg: PickLeg): boolean {
  const fair = edgeFairPrice(leg);
  return fair + 1e-9 >= BUILDER_MIN_LEG_FAIR;
}

/** Per-leg rules before a rung enters card builder pools (price, fair, angle, L10, structural). */
export function legPassesBuilderRungPickGates(
  leg: PickLeg,
  bookie: string,
  ctx: BuilderRungContext,
  opts?: { mutateColdNote?: boolean }
): boolean {
  if (!legMeetsBuilderFairFloor(leg)) return false;
  if (isQualifyingMainPlayAngleLeg(leg) && !mainPlayL10Within10pp(leg)) {
    return false;
  }
  return qualifiesOfficialLegWithRungGatesInner(
    leg,
    bookie,
    ctx,
    opts?.mutateColdNote ?? false
  );
}

function qualifiesOfficialLegWithRungGatesInner(
  leg: PickLeg,
  bookie: string | undefined,
  ctx: BuilderRungContext,
  mutateColdNote: boolean
): boolean {
  if (
    !qualifiesPlaybookMainLeg(leg, bookie, {
      injuries: ctx.injuries,
      logsByPlayer: ctx.logsByPlayer,
    })
  ) {
    return false;
  }
  return passesBuilderRungGates(leg, bookie, ctx, { mutateColdNote });
}

export function builderRungPickBlockReason(
  leg: PickLeg,
  bookie: string,
  ctx: BuilderRungContext
): string | null {
  if (!legMeetsBuilderFairFloor(leg)) {
    return `fair ${edgeFairPrice(leg).toFixed(2)} < ${BUILDER_MIN_LEG_FAIR}`;
  }
  if (isQualifyingMainPlayAngleLeg(leg) && !mainPlayL10Within10pp(leg)) {
    return "L10 tail gap > 10pp";
  }
  const price = legPriceAtBookie(leg, bookie);
  if (price == null) return "no price at bookie";
  if (isQualifyingMainPlayAngleLeg(leg)) {
    if (!mainPlayAngleLegPriceOk(leg, bookie)) {
      return `price $${price.toFixed(2)} below $${PLAYBOOK_OFFICIAL_PRICE_MIN} band`;
    }
  } else if (price + 1e-9 < PLAYBOOK_OFFICIAL_PRICE_MIN) {
    return `price $${price.toFixed(2)} < $${PLAYBOOK_OFFICIAL_PRICE_MIN}`;
  }
  if (
    !qualifiesPlaybookMainLeg(leg, bookie, {
      injuries: ctx.injuries,
      logsByPlayer: ctx.logsByPlayer,
    })
  ) {
    return "playbook main leg eligibility";
  }
  if (lineAboveAbsenceSampleAvg(leg) && !isQualifyingMainPlayAngleLeg(leg)) {
    return "line above absence without-sample avg";
  }
  if (priceMoreThan10PctUnderFair(leg, bookie)) {
    return "price >10% under fair";
  }
  if (!passesBuilderRungGates(leg, bookie, ctx, { mutateColdNote: false })) {
    return "builder rung gate (sample rate, cold without, or fair band)";
  }
  return null;
}

export function passesBuilderRungGates(
  leg: PickLeg,
  bookie: string | undefined,
  ctx: BuilderRungContext,
  opts?: { mutateColdNote?: boolean }
): boolean {
  if (!CORE_MARKETS.has(leg.market)) return true;
  const priceGated =
    playbookAbsencePlay(leg) ||
    isQualifyingMainPlayAngleLeg(leg) ||
    (leg.tags ?? []).includes("R1-rate");
  if (!priceGated) {
    return true;
  }
  if (lineAboveAbsenceSampleAvg(leg) && !isQualifyingMainPlayAngleLeg(leg)) {
    return false;
  }
  if (ctx.injuries?.length && ctx.logsByPlayer) {
    const rate = absenceSampleHitRateAtLine({
      leg,
      injuries: ctx.injuries,
      logsByPlayer: ctx.logsByPlayer,
    });
    if (rate != null && !meetsAbsenceSampleHitRate(rate)) return false;
    const cold = coldWithoutSampleNote(leg, ctx);
    if (cold) {
      if (opts?.mutateColdNote) appendColdAdminNote(leg, cold);
      return false;
    }
  }
  if (priceMoreThan10PctUnderFair(leg, bookie)) return false;
  return true;
}

export function validBuilderRungsAtBookie(
  seed: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  ctx: BuilderRungContext,
  opts?: { mutateColdNote?: boolean; nearLinePolicy?: NearLineCardRungPolicy }
): PickLeg[] {
  const rungs = siblingRungs(catalog, seed).filter((r) =>
    qualifiesPlaybookMainStructural(r)
  );
  const valid: PickLeg[] = [];
  for (const rung of rungs) {
    const p = asBookieLeg(rung, bookie, catalog, index);
    if (!p) continue;
    const price = legPriceAtBookie(p, bookie);
    if (price == null) continue;
    if (price > PLAYBOOK_OFFICIAL_PRICE_MAX + 1e-9) continue;
    if (
      !legPassesBuilderRungPickGates(p, bookie, ctx, {
        mutateColdNote: opts?.mutateColdNote,
      })
    ) {
      continue;
    }
    if (
      opts?.nearLinePolicy &&
      !legPassesNearLineCardRungLimit(p, opts.nearLinePolicy, bookie, catalog, index)
    ) {
      continue;
    }
    valid.push(p);
  }
  valid.sort((a, b) => compareTeamSlotCandidate(a, b, bookie));
  return valid;
}

export function selectBuilderRungAtBookie(
  seed: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  ctx: BuilderRungContext,
  opts?: { nearLinePolicy?: NearLineCardRungPolicy }
): PickLeg | null {
  const valid = validBuilderRungsAtBookie(seed, bookie, catalog, index, ctx, {
    mutateColdNote: true,
    nearLinePolicy: opts?.nearLinePolicy,
  });
  const angle = valid.find((r) => isQualifyingMainPlayAngleLeg(r));
  return angle ?? null;
}

/** Next higher line with price at bookie that passes all builder pick gates. */
export function selectNextValidBuilderRungAtBookie(
  mainLeg: PickLeg,
  bookie: string,
  catalog: PickLeg[],
  index: CatalogMarketIndex,
  ctx: BuilderRungContext,
  opts?: { nearLinePolicy?: NearLineCardRungPolicy }
): PickLeg | null {
  const rungs = siblingRungs(catalog, mainLeg)
    .filter((r) => r.line > mainLeg.line && qualifiesPlaybookMainStructural(r))
    .sort((a, b) => a.line - b.line);
  for (const rung of rungs) {
    const p = asBookieLeg(rung, bookie, catalog, index);
    if (!p) continue;
    if (legPriceAtBookie(p, bookie) == null) continue;
    if (!legPassesBuilderRungPickGates(p, bookie, ctx, { mutateColdNote: true })) {
      continue;
    }
    if (
      opts?.nearLinePolicy &&
      !legPassesNearLineCardRungLimit(p, opts.nearLinePolicy, bookie, catalog, index)
    ) {
      continue;
    }
    return p;
  }
  return null;
}

export function compareTeamSlotCandidate(a: PickLeg, b: PickLeg, bookie?: string): number {
  const pref = compareMainPlayPreference(b, a, bookie);
  if (pref !== 0) return pref;
  const rankA = mainPlayAngleRankKey(a);
  const rankB = mainPlayAngleRankKey(b);
  if (Math.abs(rankB - rankA) > 1e-12) return rankB - rankA;
  const fairA = edgeFairPrice(a);
  const fairB = edgeFairPrice(b);
  const pvA = fairA > 1 ? (a.bestPrice ?? 0) / fairA : 0;
  const pvB = fairB > 1 ? (b.bestPrice ?? 0) / fairB : 0;
  if (Math.abs(pvB - pvA) > 1e-12) return pvB - pvA;
  return b.probability - a.probability;
}

export function pruneOneLegPerTeam(pool: PickLeg[], slateSize: number, bookie?: string): PickLeg[] {
  if (slateSize > 0 && slateSize <= 2) return pool;
  const byTeam = new Map<string, PickLeg>();
  for (const leg of pool) {
    const cur = byTeam.get(leg.team);
    if (!cur || compareTeamSlotCandidate(leg, cur, bookie) > 0) {
      byTeam.set(leg.team, leg);
    }
  }
  return [...byTeam.values()];
}

export function builderRungContextFromAngleFirst(
  angleFirst?: BuilderRungContext
): BuilderRungContext {
  return {
    injuries: angleFirst?.injuries,
    logsByPlayer: angleFirst?.logsByPlayer,
  };
}

export function qualifiesOfficialLegWithRungGates(
  leg: PickLeg,
  bookie: string | undefined,
  ctx: BuilderRungContext,
  mutateColdNote = true
): boolean {
  if (bookie == null) return false;
  return qualifiesOfficialLegWithRungGatesInner(leg, bookie, ctx, mutateColdNote);
}

/** Parse absence sample from reasons (for tests without game logs). */
export function absenceSampleAvgForMarket(leg: PickLeg): number | null {
  for (const r of leg.reasons ?? []) {
    const sample = parseAbsenceStatSample(r.text ?? "");
    if (!sample) continue;
    const want = leg.market === "3pm" ? "3pm" : leg.market;
    if (sample.stat !== want) continue;
    return sample.without;
  }
  return absenceAvgFromLeg(leg);
}