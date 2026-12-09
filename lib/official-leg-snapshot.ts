import type { Market, MultiBet, PickLeg } from "./types.js";
import { selfHostedHeadshotRelPath } from "./headshot-paths.js";
import type { OfficialLegSnapshot } from "./official-card-time.js";
import { legPriceAtBookieWithCatalog } from "./single-bookie.js";
import { freezeLegTier, normalizeLegTier } from "./leg-tier.js";
import { gateLegReasons } from "./reason-gate.js";
import { topReasonLines } from "./leg-reason-types.js";

export function freezeOfficialLegSnapshots(
  multis: MultiBet[],
  picksById: Map<string, PickLeg>,
  catalog: PickLeg[]
): Record<string, OfficialLegSnapshot> {
  const out: Record<string, OfficialLegSnapshot> = {};
  for (const multi of multis) {
    const bookie = multi.bestBookie ?? "";
    for (const id of multi.legs) {
      if (out[id]) continue;
      const leg = picksById.get(id);
      if (!leg) continue;
      const price =
        bookie && bookie.length
          ? legPriceAtBookieWithCatalog(leg, bookie, catalog)
          : leg.bestPrice ?? undefined;
      out[id] = {
        id: leg.id,
        playerId: leg.playerId,
        playerName: leg.playerName,
        headshotUrl: leg.headshotUrl,
        gameId: leg.gameId,
        team: leg.team,
        opponent: leg.opponent,
        market: leg.market,
        line: leg.line,
        publishedBookie: bookie,
        publishedPrice: price != null && price > 1 ? price : undefined,
        fairPrice: leg.fairPrice,
        takeAt: leg.takeAt,
        probability: leg.probability,
        reasons: (leg.reasons ?? []).map((r) => ({ ...r })),
        reasonLine: leg.reasonLine,
        recentVsLine: leg.recentVsLine,
        recentTenVsLine: leg.recentTenVsLine,
        lastTenStatValues: leg.lastTenStatValues
          ? [...leg.lastTenStatValues]
          : undefined,
        lastTenBoxScores: leg.lastTenBoxScores
          ? leg.lastTenBoxScores.map((r) => ({ ...r }))
          : undefined,
        bookiePrices: leg.bookiePrices ? { ...leg.bookiePrices } : undefined,
        feedLineNote: leg.feedLineNote,
        questionable: leg.questionable,
        tags: leg.tags ? [...leg.tags] : undefined,
        legTier: freezeLegTier(leg, bookie),
        ...(leg.h2hSnapshot ? { h2hSnapshot: leg.h2hSnapshot } : {}),
      };
    }
  }
  return out;
}

export function officialCardPrimaryBookie(multis: MultiBet[]): string {
  const main = multis.find((m) => m.type === "mainPlay");
  return main?.bestBookie ?? multis.find((m) => m.bestBookie)?.bestBookie ?? "";
}

/** Display-time headshot for frozen snapshots (JSON keeps original URL). */
export function snapshotHeadshotUrlForDisplay(
  snap: OfficialLegSnapshot,
  selfHostedIds?: Set<string>
): string {
  if (selfHostedIds?.has(snap.playerId)) {
    return selfHostedHeadshotRelPath(snap.playerId);
  }
  const stored = snap.headshotUrl?.trim() ?? "";
  if (stored.startsWith("headshots/")) return stored;
  return selfHostedHeadshotRelPath(snap.playerId);
}

function pickLegFromSnapshotInner(
  snap: OfficialLegSnapshot,
  selfHostedIds?: Set<string>
): PickLeg {
  const bookie = snap.publishedBookie;
  const price = snap.publishedPrice;
  const bookiePrices = snap.bookiePrices
    ? { ...snap.bookiePrices }
    : price != null && bookie
      ? { [bookie]: price }
      : undefined;
  return {
    id: snap.id,
    playerId: snap.playerId,
    playerName: snap.playerName,
    headshotUrl: snapshotHeadshotUrlForDisplay(snap, selfHostedIds),
    gameId: snap.gameId,
    team: snap.team,
    opponent: snap.opponent ?? "",
    market: snap.market as Market,
    line: snap.line,
    probability: snap.probability,
    fairPrice: snap.fairPrice,
    takeAt: snap.takeAt,
    tags: snap.tags ?? [],
    reasons: [...snap.reasons],
    reasonLine: snap.reasonLine,
    recentVsLine: snap.recentVsLine,
    recentTenVsLine: snap.recentTenVsLine,
    lastTenStatValues: snap.lastTenStatValues,
    lastTenBoxScores: snap.lastTenBoxScores
      ? snap.lastTenBoxScores.map((r) => ({ ...r }))
      : undefined,
    bookiePrices,
    bestBookie: bookie,
    bestPrice: price,
    feedLineNote: snap.feedLineNote,
    questionable: snap.questionable,
    starterEligible: true,
    ...(snap.legTier ? { legTier: normalizeLegTier(snap.legTier) } : {}),
    ...(snap.h2hSnapshot ? { h2hSnapshot: snap.h2hSnapshot } : {}),
  };
}

export function pickLegFromSnapshot(snap: OfficialLegSnapshot): PickLeg {
  return pickLegFromSnapshotInner(snap);
}

export function picksByIdFromOfficialSnapshots(
  snapshots: Record<string, OfficialLegSnapshot> | undefined,
  livePicks: PickLeg[]
): Map<string, PickLeg> {
  const live = new Map(livePicks.map((p) => [p.id, p]));
  if (!snapshots) return live;
  const out = new Map<string, PickLeg>();
  for (const [id, snap] of Object.entries(snapshots)) {
    const live = livePicks.find((p) => p.id === id);
    const reasonSource =
      live?.reasons?.length && live.reasons.length > 0 ? live.reasons : snap.reasons;
    const reasons = gateLegReasons(reasonSource, snap.market, 3, snap.line);
    const leg = pickLegFromSnapshotInner(snap);
    leg.reasons = reasons;
    leg.reasonLine = topReasonLines(reasons, 3);
    if (
      (!leg.lastTenStatValues || leg.lastTenStatValues.length === 0) &&
      live?.lastTenStatValues?.length
    ) {
      leg.lastTenStatValues = [...live.lastTenStatValues];
    }
    if (
      (!leg.lastTenBoxScores || leg.lastTenBoxScores.length === 0) &&
      live?.lastTenBoxScores?.length
    ) {
      leg.lastTenBoxScores = live.lastTenBoxScores.map((r) => ({ ...r }));
    }
    if (
      (!leg.recentTenVsLine || leg.recentTenVsLine.length === 0) &&
      live?.recentTenVsLine?.length
    ) {
      leg.recentTenVsLine = [...live.recentTenVsLine];
    }
    out.set(id, leg);
  }
  for (const p of livePicks) {
    if (!out.has(p.id)) out.set(p.id, p);
  }
  return out;
}