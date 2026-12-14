import type { MultiBet, MultiType, PickLeg } from "./types.js";
import { crossGameMultiHasClash, multiHasClash, sameGameLegsCompete } from "./clash.js";
import { bestEdgeMultiQuote } from "./best-multi-bookie.js";
import { combinedPriceForBookieWithCatalog } from "./single-bookie.js";
import {
  gateLineViolation,
  qualifiesCrossBoostLeg,
  qualifiesOfficialBoostLeg,
  qualifiesMainPlayPoolLeg,
} from "./main-play-eligibility.js";
import { qualifiesCardBuilderLeg } from "./builder-leg-eligibility.js";
import { legHasSupportiveReason } from "./picks-supportive-filter.js";
import { qualifiesCrossGameSgmLeg } from "./cross-game-sgm-leg.js";
import {
  CROSS_SGM_MIN_GAMES,
  CROSS_SGM_MAX_LEGS,
  CROSS_LEGS_PER_GAME,
  CROSS_LEGS_PER_GAME_MAX,
} from "./same-game-sgm-search.js";
import {
  DOUBLE_UP_MIN,
  DOUBLE_UP_MAX,
  BOOSTER_COMBINED_MAX,
} from "./pricing-config.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import { combinedFairAndTakeAt, DEFAULT_MIN_EDGE } from "./multi-combined.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { builderLegMeetsCardPrice } from "./builder-leg-eligibility.js";
import {
  resolveShownBookieQuote,
  type ShownBookieLegQualifies,
} from "./multi-shown-bookie.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import {
  cappedStarterProductionOk,
  clearsMinutesFloor,
} from "./capped-starter-minutes.js";
import {
  LONGSHOT_COMBINED_MIN,
  LONGSHOT_LEG_PRICE_MAX,
  LONGSHOT_LEG_PRICE_MIN,
  PLAYBOOK_MAIN_LEGS_MIN,
  PLAYBOOK_MAIN_COMBINED_MAX,
  qualifiesPlaybookMainLeg,
} from "./playbook-official-eligibility.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import {
  qualifiesDoubleUpEvValueFill,
  qualifiesMainPlayEvValueFill,
} from "./main-play-ev-value-fill.js";
import {
  builderRungContextFromAngleFirst,
  passesBuilderRungGates,
  qualifiesOfficialLegWithRungGates,
} from "./playbook/builder-rung-gates.js";
import { getAngleFirstContext } from "./angle-first-official.js";
import {
  buildContingentLegIndex,
  contingentBlendedMeetsCardPrice,
} from "./contingent-card-build.js";
import {
  qualifiesPlaybookOfficialLeg,
  playbookOfficialLegMeetsEdge,
} from "./playbook-official-eligibility.js";

function bandGateIssue(
  label: string,
  shownTotal: number | null,
  buildTotal: number | null,
  min: number,
  max: number
): string | null {
  if (shownTotal == null || buildTotal == null) {
    return `${label}: bookie total missing for band $${min}–$${max}`;
  }
  if (shownTotal < min - 1e-9) {
    return `${label}: bookie total ${shownTotal.toFixed(2)} below $${min}`;
  }
  if (buildTotal > max + 1e-9) {
    return `${label}: bookie build total ${buildTotal.toFixed(2)} above $${max}`;
  }
  return null;
}

function playbookGateActive(legs: PickLeg[]): boolean {
  return legs.length > 0 && legs.every((l) => playbookPlayFromLeg(l) != null);
}

function gateLegQualifies(
  type: MultiType,
  catalog: PickLeg[],
  legs?: PickLeg[]
): ShownBookieLegQualifies | undefined {
  if (type === "mainPlay") {
    const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
    return (leg, bookie) => qualifiesOfficialLegWithRungGates(leg, bookie, ctx);
  }
  if (type === "boostSgm") {
    return (leg, bookie) => qualifiesOfficialBoostLeg(leg, bookie);
  }
  if (type === "crossGameSgm") {
    return (leg, bookie) => qualifiesCrossGameSgmLeg(leg, bookie, catalog);
  }
  return undefined;
}

const MIN_LEG_FAIR = 1.3;

export interface GateResult {
  ok: boolean;
  violations: string[];
}

function isQ1Market(market: string): boolean {
  return market.startsWith("q1");
}

function expectedMultiTakeAt(legs: PickLeg[]): number {
  return combinedFairAndTakeAt(legs, DEFAULT_MIN_EDGE).takeAt;
}

/** Product of per-leg take-ats — used only for builder range rules (7–10 etc.). */
function takeAtProduct(legs: PickLeg[]): number {
  return Math.round(legs.reduce((acc, l) => acc * l.takeAt, 1) * 100) / 100;
}

function checkLegEligibility(type: MultiType, leg: PickLeg, multiLabel: string): string[] {
  if (type === "crossGameSgm") {
    return [];
  }
  const allowQ1 = type === "q1Multi";
  const issues: string[] = [];
  const lineIssue = gateLineViolation(leg, allowQ1, {
    mainPlay: type === "mainPlay",
  });
  if (lineIssue) issues.push(`${multiLabel}: ${lineIssue}`);
  return issues;
}

type MarketRungCache = Map<string, PickLeg[]>;

export function buildMarketRungCache(picksById: Map<string, PickLeg>): MarketRungCache {
  const cache: MarketRungCache = new Map();
  for (const p of picksById.values()) {
    const key = `${p.playerId}|${p.market}`;
    const arr = cache.get(key) ?? [];
    arr.push(p);
    cache.set(key, arr);
  }
  for (const arr of cache.values()) {
    arr.sort((a, b) => a.line - b.line);
  }
  return cache;
}

function marketRungs(
  leg: PickLeg,
  picksById: Map<string, PickLeg>,
  cache?: MarketRungCache
): PickLeg[] {
  const key = `${leg.playerId}|${leg.market}`;
  if (cache?.has(key)) return cache.get(key)!;
  const same = [...picksById.values()].filter(
    (p) => p.playerId === leg.playerId && p.market === leg.market
  );
  same.sort((a, b) => a.line - b.line);
  cache?.set(key, same);
  return same;
}

function rungIndex(leg: PickLeg, picksById: Map<string, PickLeg>): number {
  return marketRungs(leg, picksById).findIndex((p) => p.line === leg.line);
}

function checkBoosterSteps(
  main: MultiBet | undefined,
  legs: PickLeg[],
  picksById: Map<string, PickLeg>,
  rungCache?: MarketRungCache
): string[] {
  const issues: string[] = [];
  if (!main) {
    issues.push("Booster: no Main Play to compare");
    return issues;
  }
  const mainLegs = main.legs
    .map((id) => picksById.get(id))
    .filter(Boolean) as PickLeg[];

  for (const mainLeg of mainLegs) {
    const boostLeg = legs.find(
      (l) => l.playerId === mainLeg.playerId && l.market === mainLeg.market
    );
    if (!boostLeg) {
      issues.push(`Booster: missing leg for ${mainLeg.playerName} ${mainLeg.market}`);
      continue;
    }
    const rungs = marketRungs(mainLeg, picksById, rungCache);
    const mainIdx = rungs.findIndex((p) => p.line === mainLeg.line);
    const boostIdx = rungs.findIndex((p) => p.line === boostLeg.line);
    if (boostIdx < mainIdx) {
      issues.push(`Booster: ${mainLeg.playerName} below Main rung`);
    }
    if (boostIdx > mainIdx + 1) {
      const bookie = main.bestBookie;
      const gaps = rungs.slice(mainIdx + 1, boostIdx);
      const skipUnpricedOnly =
        bookie != null &&
        gaps.length > 0 &&
        gaps.every((r) => legPriceAtBookie(r, bookie) == null);
      if (!skipUnpricedOnly) {
        issues.push(`Booster: ${mainLeg.playerName} more than +1 rung above Main`);
      }
    }
  }
  return issues;
}

function checkTypeRules(
  type: MultiType,
  legs: PickLeg[],
  label: string,
  multi: MultiBet,
  shownBookie: string,
  shownTotal: number | null,
  buildTotal: number | null,
  catalog?: PickLeg[],
  slateSize?: number
): string[] {
  const issues: string[] = [];
  const fair = Math.round((1 / legs.reduce((a, l) => a * l.probability, 1)) * 100) / 100;

  for (const leg of legs) {
    issues.push(...checkLegEligibility(type, leg, label));
  }

  if (type === "mainPlay") {
    const perGame = new Map<string, PickLeg[]>();
    const perTeam = new Map<string, number>();
    for (const leg of legs) {
      const arr = perGame.get(leg.gameId) ?? [];
      arr.push(leg);
      perGame.set(leg.gameId, arr);
      perTeam.set(leg.team, (perTeam.get(leg.team) ?? 0) + 1);
    }
    if (legs.length < PLAYBOOK_MAIN_LEGS_MIN) {
      issues.push(
        `Main Play: ${legs.length} legs (need at least ${PLAYBOOK_MAIN_LEGS_MIN})`
      );
    }
    const singleGame = slateSize === 1;
    const twoGame = slateSize === 2;
    if (singleGame) {
      for (const [team, n] of perTeam) {
        if (n > 2) {
          issues.push(`Main Play: more than 2 legs from ${team}`);
          break;
        }
      }
    } else if (!twoGame) {
      for (const [team, n] of perTeam) {
        if (n > 1) {
          issues.push(`Main Play: more than 1 leg from ${team}`);
          break;
        }
      }
    }
    const maxLegsPerGame = singleGame ? 3 : 2;
    for (const group of perGame.values()) {
      if (group.length > maxLegsPerGame) {
        issues.push(
          `Main Play: more than ${maxLegsPerGame} legs from one game`
        );
        break;
      }
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          if (sameGameLegsCompete(group[i]!, group[j]!)) {
            issues.push(`Main Play: competing same-game legs`);
          }
        }
      }
    }
    const band = bandGateIssue(
      "Main Play",
      shownTotal,
      buildTotal,
      0,
      PLAYBOOK_MAIN_COMBINED_MAX
    );
    if (band) issues.push(band);
    if (shownBookie) {
      const ctx = builderRungContextFromAngleFirst(getAngleFirstContext());
      const ok = legs.every((l) => {
        if (isQualifyingMainPlayAngleLeg(l)) {
          return qualifiesOfficialLegWithRungGates(l, shownBookie, ctx);
        }
        if (qualifiesMainPlayEvValueFill(l, shownBookie)) {
          return passesBuilderRungGates(l, shownBookie, ctx, { mutateColdNote: false });
        }
        return qualifiesOfficialLegWithRungGates(l, shownBookie, ctx);
      });
      if (!ok) {
        issues.push(
          "Main Play: leg fails Main Play gate (angle, $1.50+, strength then price vs fair)"
        );
      }
    }
  }
  if (type === "doubleUp") {
    const playbook = playbookGateActive(legs);
    if (legs.length < 1 || legs.length > 2) {
      issues.push(`Best Double Up: ${legs.length} legs (need 1–2)`);
    }
    const band = bandGateIssue(
      "Best Double Up",
      shownTotal,
      buildTotal,
      DOUBLE_UP_MIN,
      DOUBLE_UP_MAX
    );
    if (band) issues.push(band);
    if (playbook) {
      if (
        shownBookie &&
        !legs.every(
          (l) =>
            qualifiesCardBuilderLeg(l, shownBookie) ||
            qualifiesDoubleUpEvValueFill(l, shownBookie)
        )
      ) {
        issues.push("Best Double Up: leg fails card builder eligibility at shown bookie");
      }
    } else {
      if (
        !legs.every(
          (l) =>
            qualifiesDoubleUpEvValueFill(l, shownBookie) ||
            (l.starterEligible === true &&
              isMainPlayStatLine(l.market, l.line) &&
              !l.market.startsWith("q1"))
        )
      ) {
        issues.push("Best Double Up: leg fails starter/main-line eligibility");
      }
      if (
        shownBookie &&
        !legs.every(
          (l) =>
            qualifiesCardBuilderLeg(l, shownBookie) ||
            qualifiesDoubleUpEvValueFill(l, shownBookie)
        )
      ) {
        issues.push("Best Double Up: leg fails card builder eligibility at shown bookie");
      }
      if (
        !legs.every(
          (l) => legHasSupportiveReason(l) || qualifiesDoubleUpEvValueFill(l, shownBookie)
        )
      ) {
        issues.push("Best Double Up: leg missing supportive reason");
      }
    }
  }
  if (type === "booster" && fair < 1) {
    issues.push("Booster: invalid fair");
  }
  if (type === "booster") {
    if (legs.length > 4) {
      issues.push(`Booster: ${legs.length} legs (max 4)`);
    }
    const band = bandGateIssue("Booster", shownTotal, buildTotal, 1, BOOSTER_COMBINED_MAX);
    if (band) issues.push(band);
  }
  if (type === "boostSgm") {
    if (legs.length < 2 || legs.length > 5) {
      issues.push(`Best SGM: ${legs.length} legs (need 2–5)`);
    }
    const bookTotal =
      multi.bestBookieTotal ??
        bestEdgeMultiQuote(legs, {
          buildBookie: multi.bestBookie,
          catalog: catalog ?? legs,
        })?.total ??
        null;
    if (bookTotal == null || bookTotal < 2) {
      issues.push(
        `Best SGM: bookie total ${bookTotal != null ? bookTotal.toFixed(2) : "?"} below $2`
      );
    }
    if (shownBookie && !legs.every((l) => qualifiesOfficialBoostLeg(l, shownBookie))) {
      issues.push("Best SGM: leg fails starter/main-line eligibility");
    }
    for (const leg of legs) {
      const angle =
        (leg.tags ?? []).some((tag) => tag.startsWith("playbook:")) ||
        (leg.tags ?? []).includes("R1-rate");
      if (angle) continue;
      if (!clearsMinutesFloor(leg, 24)) {
        issues.push(`Best SGM: ${leg.playerName} projected ${(leg.projectedMinutes ?? 0).toFixed(0)} min (<24)`);
      }
    }
  }
  if (type === "longshot") {
    const playbook = playbookGateActive(legs);
    const legacyMulti = legs.length > 1;
    if (legacyMulti) {
      const longMin = playbook ? LONGSHOT_COMBINED_MIN : 30;
      const longMax = playbook ? LONGSHOT_LEG_PRICE_MAX ** 2 : 150;
      const band = bandGateIssue("Longshot", shownTotal, buildTotal, longMin, longMax);
      if (band) {
        issues.push(
          playbook
            ? band.replace(
                `$${longMin}–$${longMax}`,
                `$${LONGSHOT_LEG_PRICE_MIN}–$${LONGSHOT_LEG_PRICE_MAX} per leg (combo band)`
              )
            : band
        );
      }
      if (!playbook) {
        const hasSpecial = legs.some((l) => ["dd", "td"].includes(l.market));
        if (!hasSpecial && !legs.every((l) => l.market === "pts" && l.line >= 30)) {
          issues.push("Longshot: need priced DD/TD or 30+ pts starters");
        }
      }
      if (!playbook && !legs.every((l) => legHasSupportiveReason(l))) {
        issues.push("Longshot: leg missing supportive reason");
      }
      const byGame = new Map<string, number>();
      const byTeam = new Map<string, number>();
      for (const l of legs) {
        byGame.set(l.gameId, (byGame.get(l.gameId) ?? 0) + 1);
        byTeam.set(l.team, (byTeam.get(l.team) ?? 0) + 1);
      }
      const maxPerGame = slateSize === 1 ? 3 : 2;
      for (const [gid, n] of byGame) {
        if (n > maxPerGame) {
          issues.push(`Longshot: game ${gid} has ${n} legs (max ${maxPerGame})`);
        }
      }
      if (slateSize === 1) {
        for (const [team, n] of byTeam) {
          if (n > 2) {
            issues.push(`Longshot: more than 2 legs from ${team}`);
            break;
          }
        }
        for (let i = 0; i < legs.length; i++) {
          for (let j = i + 1; j < legs.length; j++) {
            if (sameGameLegsCompete(legs[i]!, legs[j]!)) {
              issues.push("Longshot: competing same-game legs");
            }
          }
        }
      }
    } else {
      if (legs.length !== 1) {
        issues.push(`Longshot: ${legs.length} legs (need exactly 1)`);
      }
      const leg = legs[0];
      if (leg) {
        if (leg.market === "3pm") {
          issues.push("Longshot: threes legs are not eligible");
        }
        if (!isQualifyingMainPlayAngleLeg(leg)) {
          issues.push("Longshot: leg is not a gated Main Play angle");
        }
        const price =
          shownTotal ??
          buildTotal ??
          (shownBookie ? legPriceAtBookie(leg, shownBookie) : leg.bestPrice);
        if (
          price == null ||
          price + 1e-9 < LONGSHOT_LEG_PRICE_MIN ||
          price > LONGSHOT_LEG_PRICE_MAX + 1e-9
        ) {
          issues.push(
            `Longshot: price $${price?.toFixed(2) ?? "?"} outside $${LONGSHOT_LEG_PRICE_MIN}–$${LONGSHOT_LEG_PRICE_MAX}`
          );
        }
        if (!leg.starterEligible && !cappedStarterProductionOk(leg)) {
          issues.push("Longshot: leg fails starter / minutes-riser eligibility");
        }
      }
    }
    const bad3pm = legs.filter(
      (l) =>
        l.market === "3pm" &&
        !isQualifyingMainPlayAngleLeg(l) &&
        !playbookPlayFromLeg(l)
    );
    if (bad3pm.length) {
      issues.push("Longshot: forbidden 3PM legs");
    }
    if (
      !legacyMulti &&
      playbook &&
      !legs.every(
        (l) => l.starterEligible === true || cappedStarterProductionOk(l)
      )
    ) {
      issues.push("Longshot: leg fails starter eligibility");
    } else if (legacyMulti && !legs.every((l) => l.starterEligible === true)) {
      issues.push("Longshot: leg fails starter eligibility");
    }
  }
  if (type === "crossGameSgm") {
    const perGameSgm = Boolean(multi.variant);
    const byGame = new Map<string, number>();
    for (const l of legs) {
      byGame.set(l.gameId, (byGame.get(l.gameId) ?? 0) + 1);
    }
    const covered =
      multi.crossGameGroups?.length != null && multi.crossGameGroups.length > 0
        ? multi.crossGameGroups.filter(
            (g) => !g.excludedReason?.startsWith("Not offered")
          ).length
        : byGame.size;
    const slateGames = multi.crossGameGroups?.length ?? byGame.size;
    const crossNeed = perGameSgm
      ? 1
      : slateGames > 0 && slateGames <= 4
        ? 2
        : CROSS_SGM_MIN_GAMES;
    if (covered < crossNeed) {
      issues.push(`Cross-Game: ${covered} games covered (need ${crossNeed}+)`);
    }
    if (perGameSgm) {
      if (legs.length !== 2) {
        issues.push(`Cross-Game: per-game SGM needs 2 legs (has ${legs.length})`);
      }
      if (byGame.size !== 1) {
        issues.push("Cross-Game: per-game SGM legs must share one game");
      }
    }
    if (legs.length > CROSS_SGM_MAX_LEGS) {
      issues.push(`Cross-Game: ${legs.length} legs (max ${CROSS_SGM_MAX_LEGS})`);
    }
    for (const [gid, n] of byGame) {
      if (n < 1 || n > CROSS_LEGS_PER_GAME_MAX) {
        issues.push(
          `Cross-Game: game ${gid} has ${n} legs (need 1–${CROSS_LEGS_PER_GAME_MAX})`
        );
      }
    }
    const pool = catalog ?? legs;
    if (
      shownBookie &&
      !legs.every((l) => qualifiesCrossGameSgmLeg(l, shownBookie, pool))
    ) {
      issues.push("Cross-Game: leg fails cross SGM eligibility");
    }
  }
  return issues;
}

export function gateMulti(
  multi: MultiBet,
  legs: PickLeg[],
  mainPlay?: MultiBet,
  picksById?: Map<string, PickLeg>,
  rungCache?: MarketRungCache,
  slateSize?: number
): GateResult {
  const violations: string[] = [];
  const label = multi.variant ? `${multi.label} (${multi.variant})` : multi.label;

  if (legs.length !== multi.legs.length) {
    violations.push(`${label}: missing leg data`);
    return { ok: false, violations };
  }

  if (multi.type !== "q1Multi") {
    const clashes =
      multi.type === "crossGameSgm"
        ? crossGameMultiHasClash(legs)
        : multiHasClash(legs);
    if (clashes) violations.push(`${label}: leg clash`);
  }

  const catalog = picksById ? [...picksById.values()] : legs;
  const legQualifies = gateLegQualifies(multi.type, catalog, legs);
  const shown = resolveShownBookieQuote(multi, legs, catalog, legQualifies);
  const shownBookie = shown?.bookie ?? multi.bestBookie ?? multi.buildBookie ?? "";
  const shownTotal = shown?.total ?? multi.bestBookieTotal ?? null;
  const buildBookie = multi.buildBookie ?? multi.bestBookie ?? "";
  const buildTotal =
    multi.buildBookieTotal ??
    (buildBookie
      ? combinedPriceForBookieWithCatalog(legs, buildBookie, catalog)
      : null) ??
    multi.bestBookieTotal ??
    null;

  const bookieForLegs = shownBookie;
  const contingentIndex = buildContingentLegIndex(getAngleFirstContext());
  for (const leg of legs) {
    if (
      multi.type !== "crossGameSgm" &&
      multi.type !== "boostSgm" &&
      leg.fairPrice < MIN_LEG_FAIR
    ) {
      violations.push(`${label}: ${leg.playerName} fair ${leg.fairPrice.toFixed(2)} < ${MIN_LEG_FAIR}`);
    }
    if (leg.tags.includes("Check news") && multi.type !== "boostSgm") {
      violations.push(`${label}: ${leg.playerName} has Check news`);
    }
    if (
      bookieForLegs &&
      multi.type !== "q1Multi" &&
      (multi.type === "mainPlay" ||
        multi.type === "doubleUp" ||
        multi.type === "booster" ||
        multi.type === "boostSgm" ||
        multi.type === "longshot")
    ) {
      const edgeBookie = bookieForLegs;
      const contMeta = contingentIndex.get(leg.id);
      const contingentOk =
        contMeta?.meetsBuilder &&
        contingentBlendedMeetsCardPrice(leg, edgeBookie, contMeta);
      const buildEdgeOk = false;
      const edgeOk =
        multi.type === "mainPlay"
          ? true
          : buildEdgeOk
            ? true
            : contingentOk
              ? true
              : playbookPlayFromLeg(leg)
                ? builderLegMeetsCardPrice(leg, edgeBookie)
                : playbookOfficialLegMeetsEdge(leg, edgeBookie);
      if (!edgeOk) {
        violations.push(`${label}: ${leg.playerName} edge miss at ${bookieForLegs}`);
      }
    }
  }

  const takeAt = expectedMultiTakeAt(legs);
  if (Math.abs(takeAt - multi.combinedTakeAt) > 0.02) {
    violations.push(`${label}: combinedTakeAt ${multi.combinedTakeAt} ≠ fair×edge ${takeAt}`);
  }

  violations.push(
    ...checkTypeRules(
      multi.type,
      legs,
      label,
      multi,
      shownBookie,
      shownTotal,
      buildTotal,
      catalog,
      slateSize
    )
  );

  if (
    multi.type === "booster" &&
    mainPlay &&
    picksById &&
    multi.variant !== "slateAngle"
  ) {
    violations.push(...checkBoosterSteps(mainPlay, legs, picksById, rungCache));
  }

  const mixedLabel =
    multi.bestBookie ?? multi.combinedBestBookie ?? "";
  if (
    mixedLabel === "Best mix" ||
    mixedLabel === "Best across books" ||
    multi.combinedBestBookie === "Best mix" ||
    multi.combinedBestBookie === "Best across books"
  ) {
    violations.push(`${label}: forbidden mixed-bookie odds label`);
  }

  if (multi.type !== "q1Multi") {
    if (shownBookie && shownTotal != null) {
      const total = combinedPriceForBookieWithCatalog(legs, shownBookie, catalog);
      if (total == null || Math.abs(total - shownTotal) > 0.02) {
        const feed = bestEdgeMultiQuote(legs, {
          buildBookie: buildBookie || shownBookie,
          catalog,
          legQualifies,
        });
        if (
          !feed ||
          feed.bookie !== shownBookie ||
          Math.abs(feed.total - shownTotal) > 0.02
        ) {
          violations.push(`${label}: AU bookie multi total mismatch`);
        }
      }
    } else {
      violations.push(`${label}: no AU bookie multi total`);
    }
  }

  return { ok: violations.length === 0, violations };
}

export function gateAllMultis(
  multis: MultiBet[],
  picksById: Map<string, PickLeg>,
  catalog?: PickLeg[]
): {
  multis: MultiBet[];
  violations: string[];
  dropped: MultiBet[];
  droppedReasons: Map<string, string[]>;
} {
  const violations: string[] = [];
  const kept: MultiBet[] = [];
  const dropped: MultiBet[] = [];
  const droppedReasons = new Map<string, string[]>();

  const pool = catalog ?? [...picksById.values()];
  void pool;

  const mainPlay = multis.find((m) => m.type === "mainPlay");
  const rungCache = buildMarketRungCache(picksById);

  for (const multi of multis) {
    const legs = multi.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
    const result = gateMulti(multi, legs, mainPlay, picksById, rungCache);
    violations.push(...result.violations);
    if (result.ok) kept.push(multi);
    else {
      dropped.push(multi);
      const key = `${multi.type}|${multi.variant ?? ""}|${multi.legs.join(",")}`;
      droppedReasons.set(key, result.violations);
    }
  }

  return { multis: kept, violations, dropped, droppedReasons };
}