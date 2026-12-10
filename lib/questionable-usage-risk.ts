import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, InjuryStatus, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import {
  absenceSamples,
  computeVolumeLifts,
  statMatchedAngles,
  type VolumeLifts,
} from "./absence-angle-engine.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { combineTeammateInjuryReasonForMarket, isInjuryRedistributionReason } from "./injury-reason.js";
import { playerLastName } from "./player-last-name.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { mainPlayAbsenceLiftFromLeg } from "./main-play-angle-lift.js";

function playbookAbsencePlay(leg: PickLeg): boolean {
  const play = playbookPlayFromLeg(leg);
  return play === "R1" || play === "R2" || play === "R3" || play === "R4";
}

export type QuestionableUsageRisk = {
  injury: InjuryEntry;
  lifts: VolumeLifts;
};

function sameTeamAsLeg(inj: InjuryEntry, leg: PickLeg): boolean {
  return inj.teamName === leg.team || inj.teamId === leg.team;
}

function teamOutsTonight(injuries: InjuryEntry[], leg: PickLeg): InjuryEntry[] {
  return injuries.filter(
    (i) =>
      i.playerId &&
      i.playerId !== leg.playerId &&
      isOutOrDoubtful(i.status) &&
      sameTeamAsLeg(i, leg)
  );
}

export function isReturnUncertaintyStatus(
  status: InjuryStatus,
  inj?: InjuryEntry
): boolean {
  if (status === "Questionable" || status === "Doubtful") return true;
  const flags = inj?.adminFlags ?? [];
  if (flags.some((f) => /\bgtd\b/i.test(f))) return true;
  return false;
}

function coreMarket(market: PickLeg["market"]): "pts" | "reb" | "ast" | "3pm" | null {
  if (market === "pts" || market === "q1pts") return "pts";
  if (market === "reb" || market === "q1reb") return "reb";
  if (market === "ast" || market === "q1ast") return "ast";
  if (market === "3pm") return "3pm";
  return null;
}

function positionGroup(pos?: string): "guard" | "wing" | "big" {
  const p = (pos ?? "").toUpperCase();
  if (p.includes("G")) return "guard";
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  return "wing";
}

function positionFromCache(cache: GameLogCacheFile | undefined, playerId: string): string | undefined {
  return cache?.[playerId]?.position;
}

function positionsCompeteForMarket(
  market: "pts" | "reb" | "ast" | "3pm",
  legPos?: string,
  injPos?: string
): boolean {
  const g1 = positionGroup(legPos);
  const g2 = positionGroup(injPos);
  if (g1 === g2) return true;
  if (market === "reb") return g1 === "big" || g2 === "big";
  if (market === "pts" || market === "ast" || market === "3pm") {
    return g1 === "guard" || g2 === "guard";
  }
  return false;
}

function meanStat(games: PlayerGameLog[], field: "pts" | "reb" | "ast" | "threes"): number {
  if (!games.length) return 0;
  return (
    games.reduce(
      (s, g) =>
        s + (field === "threes" ? (g.threes ?? 0) : field === "pts" ? coalescePts(g.pts) : g[field]),
      0
    ) / games.length
  );
}

function statAtLine(g: PlayerGameLog, market: PickLeg["market"], line: number): number {
  if (market === "3pm") return g.threes ?? 0;
  const core = coreMarket(market);
  if (core === "pts" || core === "reb" || core === "ast") return g[core] ?? 0;
  return 0;
}

function rotationLegOnMultiOutTeam(leg: PickLeg, injuries: InjuryEntry[]): boolean {
  const outs = teamOutsTonight(injuries, leg);
  if (outs.length < 2) return false;
  const market = coreMarket(leg.market);
  if (!market) return false;
  if ((leg.projectedMinutes ?? 0) + 1e-9 < 20) return false;
  return true;
}

/** Leg value assumes one or more teammates are out tonight. */
export function legReliesOnTeammateAbsence(
  leg: PickLeg,
  injuries: InjuryEntry[],
  logsByPlayer?: Map<string, PlayerGameLog[]>
): boolean {
  if (leg.absenceAdjusted || leg.preAbsenceProbability != null) return true;
  if (combineTeammateInjuryReasonForMarket(leg.reasons ?? [], leg.market)) return true;
  if ((leg.reasons ?? []).some((r) => isInjuryRedistributionReason(r.text))) return true;
  if (rotationLegOnMultiOutTeam(leg, injuries)) return true;
  if (playbookAbsencePlay(leg)) {
    const hasOut = teamOutsTonight(injuries, leg).length > 0;
    if (!hasOut) return false;
    if (mainPlayAbsenceLiftFromLeg(leg)) return true;
    if (/ out(?: →|:)/i.test(leg.reasonLine ?? "")) return true;
    return (leg.reasons ?? []).some((r) => / out(?: →|:)/i.test(r.text));
  }
  if (logsByPlayer?.size) {
    const logs = logsByPlayer.get(leg.playerId) ?? [];
    if (!logs.length) return false;
    for (const out of teamOutsTonight(injuries, leg)) {
      const lifts = computeVolumeLifts({
        beneficiaryLogs: logs,
        absentId: out.playerId!,
        logsByPlayer,
        playerId: leg.playerId,
        allowThinWithCompare: true,
      });
      if (lifts && statMatchedForMarket(leg, out, logsByPlayer, lifts)) return true;
    }
  }
  return false;
}

function statMatchedForMarket(
  leg: PickLeg,
  inj: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  lifts: VolumeLifts
): boolean {
  const market = coreMarket(leg.market);
  if (!market) return false;
  const logs = logsByPlayer.get(leg.playerId) ?? [];
  const samples = absenceSamples(logs, inj.playerId!, logsByPlayer);
  if (!samples?.without.length || !samples.with.length) return false;
  const matched = statMatchedAngles({
    lifts,
    headline: `${playerLastName(inj.playerName)} out → +1 ${market}`,
    without: samples.without,
    baseline: samples.with,
    absentName: inj.playerName,
    beneficiaryName: leg.playerName,
    withSample: samples.with.length,
  });
  if (matched.some((m) => m.market === market)) return true;
  const minLift =
    market === "pts" ? 0.8 : market === "reb" ? 0.5 : market === "ast" ? 0.4 : 0.35;
  const liftVal =
    market === "pts"
      ? lifts.pts
      : market === "reb"
        ? lifts.reb
        : market === "ast"
          ? lifts.ast
          : lifts.threes;
  if (liftVal + 1e-9 >= minLift) return true;
  if ((market === "pts" || market === "ast") && lifts.usage + 1e-9 >= 0.45) return true;
  return false;
}

function isLikelyHighUsageReturner(
  inj: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>
): boolean {
  const logs = logsByPlayer.get(inj.playerId!) ?? [];
  const played = logs.filter((g) => g.minutes >= 1);
  if (!played.length) return true;
  const recent = played.slice(0, 10);
  const avgMin = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  return avgMin + 1e-9 >= 24;
}

function emptyLifts(): VolumeLifts {
  return {
    min: 0,
    started: 0,
    fga: 0,
    fg3a: 0,
    fta: 0,
    usage: 0,
    pts: 0,
    reb: 0,
    ast: 0,
    threes: 0,
    q1pts: 0,
    q1reb: 0,
    q1ast: 0,
    potAst: 0,
    rebChances: 0,
    trackingSource: "none",
    withoutN: 0,
    withN: 0,
    confidence: 0,
    consistency: 0,
    recency: 0,
  };
}

function liftsForQuestionableSharer(input: {
  leg: PickLeg;
  inj: InjuryEntry;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): VolumeLifts | null {
  const logs = input.logsByPlayer.get(input.leg.playerId) ?? [];
  if (!logs.length) return null;
  const measured =
    computeVolumeLifts({
      beneficiaryLogs: logs,
      absentId: input.inj.playerId!,
      logsByPlayer: input.logsByPlayer,
      playerId: input.leg.playerId,
      allowThinWithCompare: true,
    }) ?? emptyLifts();
  if (statMatchedForMarket(input.leg, input.inj, input.logsByPlayer, measured)) {
    return measured;
  }
  const market = coreMarket(input.leg.market);
  if (!market) return null;
  const legPos = positionFromCache(input.cache, input.leg.playerId);
  const injPos = positionFromCache(input.cache, input.inj.playerId!);
  const multiOut =
    rotationLegOnMultiOutTeam(input.leg, input.injuries) &&
    teamOutsTonight(input.injuries, input.leg).length >= 3;
  if (!multiOut) return null;
  if (!positionsCompeteForMarket(market, legPos, injPos)) return null;
  if (!isLikelyHighUsageReturner(input.inj, input.logsByPlayer)) return null;
  const samples = absenceSamples(logs, input.inj.playerId!, input.logsByPlayer);
  if (!samples?.with.length || !samples.without.length) {
    return measured;
  }
  const statField = market === "3pm" ? "threes" : market;
  const withoutMean = meanStat(samples.without, statField);
  const withMean = meanStat(samples.with, statField);
  const drop = withoutMean - withMean;
  measured.withoutN = samples.without.length;
  measured.withN = samples.with.length;
  if (market === "pts") measured.pts = drop;
  else if (market === "reb") measured.reb = drop;
  else if (market === "ast") measured.ast = drop;
  else measured.threes = drop;
  return measured;
}

export function questionableUsageRisksForLeg(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): QuestionableUsageRisk[] {
  if (!legReliesOnTeammateAbsence(input.leg, input.injuries, input.logsByPlayer)) {
    return [];
  }
  const out: QuestionableUsageRisk[] = [];
  for (const inj of input.injuries) {
    if (!inj.playerId || inj.playerId === input.leg.playerId) continue;
    if (!sameTeamAsLeg(inj, input.leg)) continue;
    if (!isReturnUncertaintyStatus(inj.status, inj)) continue;
    if (isOutOrDoubtful(inj.status)) continue;
    const lifts = liftsForQuestionableSharer({
      leg: input.leg,
      inj,
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
      cache: input.cache,
    });
    if (!lifts) continue;
    out.push({ injury: inj, lifts });
  }
  out.sort((a, b) => {
    const market = coreMarket(input.leg.market);
    const liftA =
      market === "pts"
        ? a.lifts.pts
        : market === "reb"
          ? a.lifts.reb
          : market === "ast"
            ? a.lifts.ast
            : a.lifts.usage;
    const liftB =
      market === "pts"
        ? b.lifts.pts
        : market === "reb"
          ? b.lifts.reb
          : market === "ast"
            ? b.lifts.ast
            : b.lifts.usage;
    return liftB - liftA;
  });
  return out;
}

export function formatQuestionableUsageRiskLine(
  leg: PickLeg,
  risk: QuestionableUsageRisk
): string {
  const last = playerLastName(risk.injury.playerName);
  const ben = playerLastName(leg.playerName);
  const statusWord =
    risk.injury.status === "Doubtful"
      ? "doubtful"
      : risk.injury.adminFlags?.some((f) => /\bgtd\b/i.test(f))
        ? "GTD"
        : "questionable";
  let line = `Risk: ${last} ${statusWord} — return cuts ${ben}'s usage`;
  const market = coreMarket(leg.market);
  const { lifts } = risk;
  const ptsDrop = lifts.pts;
  const rebDrop = lifts.reb;
  const astDrop = lifts.ast;
  if (market === "pts" && Math.abs(ptsDrop) >= 0.5) {
    line += ` (~${Math.abs(ptsDrop).toFixed(1)} fewer pts with him)`;
  } else if (market === "reb" && Math.abs(rebDrop) >= 0.4) {
    line += ` (~${Math.abs(rebDrop).toFixed(1)} fewer reb with him)`;
  } else if (market === "ast" && Math.abs(astDrop) >= 0.4) {
    line += ` (~${Math.abs(astDrop).toFixed(1)} fewer ast with him)`;
  } else if (market === "3pm" && Math.abs(lifts.threes) >= 0.3) {
    line += ` (~${Math.abs(lifts.threes).toFixed(1)} fewer 3pm with him)`;
  } else if (Math.abs(lifts.usage) >= 0.35) {
    line += ` (~${Math.abs(lifts.usage).toFixed(1)} fewer shots with him)`;
  }
  return line;
}

/** Hit-implied fair when the questionable teammate plays (with-sample). */
export function fairPriceIfQuestionablePlays(
  leg: PickLeg,
  sharerId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): number | null {
  const logs = logsByPlayer.get(leg.playerId) ?? [];
  const samples = absenceSamples(logs, sharerId, logsByPlayer);
  if (!samples?.with.length) return null;
  const hits = samples.with.filter(
    (g) => statAtLine(g, leg.market, leg.line) + 1e-9 >= leg.line
  ).length;
  if (hits < 1) return null;
  const rate = hits / samples.with.length;
  if (rate <= 0) return null;
  return Math.round((1 / rate) * 100) / 100;
}

export function priceOkIfQuestionablePlays(
  leg: PickLeg,
  sharerId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  bookie?: string
): boolean {
  const fairWith = fairPriceIfQuestionablePlays(leg, sharerId, logsByPlayer);
  if (fairWith == null) return false;
  const price =
    bookie != null ? legPriceAtBookie(leg, bookie) : leg.bestPrice ?? null;
  if (price == null || price <= 1) return false;
  return price + 1e-9 >= fairWith;
}

export function legHasQuestionableUsageOfficialBlock(leg: PickLeg): boolean {
  return leg.questionableUsageBlocked === true;
}

function appendAdminNote(leg: PickLeg, note: string): void {
  const notes = leg.adminNotes ?? [];
  if (notes.includes(note)) return;
  leg.adminNotes = [...notes, note];
}

export function applyQuestionableUsageRiskToLeg(
  leg: PickLeg,
  input: {
    injuries: InjuryEntry[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    cache?: GameLogCacheFile;
    bookie?: string;
  }
): void {
  leg.questionableUsageBlocked = false;
  leg.reasons = (leg.reasons ?? []).filter((r) => !/^risk:/i.test(r.text));
  const risks = questionableUsageRisksForLeg({
    leg,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    cache: input.cache,
  });
  if (!risks.length) return;
  const primary = risks[0]!;
  const riskLine = formatQuestionableUsageRiskLine(leg, primary);
  if (!leg.reasons.some((r) => r.text === riskLine)) {
    leg.reasons.push({ type: "roleRisk", text: riskLine });
  }
  const playsOk = priceOkIfQuestionablePlays(
    leg,
    primary.injury.playerId!,
    input.logsByPlayer,
    input.bookie ?? leg.bestBookie
  );
  const market = coreMarket(leg.market);
  const multiOutSlate =
    market != null &&
    rotationLegOnMultiOutTeam(leg, input.injuries) &&
    teamOutsTonight(input.injuries, leg).length >= 3 &&
    !leg.absenceAdjusted &&
    leg.preAbsenceProbability == null &&
    positionsCompeteForMarket(
      market,
      positionFromCache(input.cache, leg.playerId),
      positionFromCache(input.cache, primary.injury.playerId!)
    );
  if (!playsOk || multiOutSlate) {
    leg.questionableUsageBlocked = true;
    appendAdminNote(
      leg,
      multiOutSlate
        ? `questionable-usage: ${playerLastName(primary.injury.playerName)} may play — multi-out usage leg @ Main Play/DU/Booster`
        : `questionable-usage: ${playerLastName(primary.injury.playerName)} may play — leg below with-sample fair @ Main Play/DU/Booster`
    );
  }
}

export function applyQuestionableUsageRiskRules(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): void {
  for (const leg of input.picks) {
    applyQuestionableUsageRiskToLeg(leg, {
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
      cache: input.cache,
      bookie: leg.bestBookie,
    });
  }
}