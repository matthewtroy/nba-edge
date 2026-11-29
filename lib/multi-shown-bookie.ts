import type { MultiBet, MultiType, PickLeg } from "./types.js";
import { bestEdgeMultiQuote, type BestEdgeMultiOpts } from "./best-multi-bookie.js";
import { combinedPriceForBookieWithCatalog } from "./single-bookie.js";

export function multiBuildBookie(multi: MultiBet): string {
  return multi.buildBookie ?? multi.bestBookie ?? "";
}

export function multiBuildTotal(multi: MultiBet): number | null {
  if (multi.buildBookieTotal != null) return multi.buildBookieTotal;
  const bookie = multiBuildBookie(multi);
  if (!bookie) return multi.bestBookieTotal ?? null;
  return multi.bestBookieTotal ?? null;
}

export type ShownBookieLegQualifies = (leg: PickLeg, bookie: string) => boolean;

export function legQualifiesDefault(leg: PickLeg, _bookie: string): boolean {
  void leg;
  void _bookie;
  return true;
}

/** Shown header bookie: best edge quote only when every leg passes eligibility at that bookie. */
export function resolveShownBookieQuote(
  multi: MultiBet,
  legs: PickLeg[],
  catalog: PickLeg[],
  legQualifies?: ShownBookieLegQualifies
): { bookie: string; total: number } | null {
  const buildBookie = multi.buildBookie ?? multi.bestBookie ?? "";
  if (!buildBookie) return null;

  const buildTotal =
    multi.buildBookieTotal ??
    combinedPriceForBookieWithCatalog(legs, buildBookie, catalog) ??
    multi.bestBookieTotal ??
    null;
  if (buildTotal == null) return null;

  const qualifies = legQualifies ?? legQualifiesDefault;
  const opts: BestEdgeMultiOpts = {
    buildBookie,
    catalog,
    legQualifies: qualifies,
  };
  const best = bestEdgeMultiQuote(legs, opts);
  if (
    best &&
    best.total > buildTotal + 1e-9 &&
    legs.every((leg) => qualifies(leg, best.bookie))
  ) {
    return { bookie: best.bookie, total: best.total };
  }
  return { bookie: buildBookie, total: buildTotal };
}

export function applyShownBookieOverlay(
  multi: MultiBet,
  legs: PickLeg[],
  catalog: PickLeg[],
  legQualifies?: ShownBookieLegQualifies
): MultiBet {
  const buildBookie = multi.buildBookie ?? multi.bestBookie ?? "";
  const buildTotal =
    multi.buildBookieTotal ??
    (buildBookie
      ? combinedPriceForBookieWithCatalog(legs, buildBookie, catalog) ??
        multi.bestBookieTotal
      : multi.bestBookieTotal) ??
    undefined;

  const shown = resolveShownBookieQuote(
    { ...multi, buildBookie, buildBookieTotal: buildTotal },
    legs,
    catalog,
    legQualifies
  );
  if (!shown) return multi;

  return {
    ...multi,
    buildBookie,
    ...(buildTotal != null ? { buildBookieTotal: Math.round(buildTotal * 100) / 100 } : {}),
    bestBookie: shown.bookie,
    bestBookieTotal: Math.round(shown.total * 100) / 100,
  };
}

export function typeLegQualifies(
  type: MultiType
): ShownBookieLegQualifies | undefined {
  return undefined;
}