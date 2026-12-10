import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, Market, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { absenceSamples } from "./absence-angle-engine.js";
import { isOutOrDoubtful } from "./injury-match.js";
import {
  combineTeammateInjuryReasonForMarket,
  isInjuryRedistributionReason,
} from "./injury-reason.js";
import { playerLastName } from "./player-last-name.js";
import {
  isReturnUncertaintyStatus,
  legReliesOnTeammateAbsence,
  questionableUsageRisksForLeg,
} from "./questionable-usage-risk.js";

const CONTINGENT_PREFIX = /^if .+ sits:/i;
const ANGLE_OFF_RE = /playing — angle off$/i;

export function isTeammateContingentBuildReason(text: string): boolean {
  return CONTINGENT_PREFIX.test(text.trim());
}

export function isTeammateAngleOffReason(text: string): boolean {
  return ANGLE_OFF_RE.test(text.trim());
}

function statField(market: Market): "pts" | "reb" | "ast" | "threes" | null {
  if (market === "3pm") return "threes";
  if (market === "q1pts" || market === "pts") return "pts";
  if (market === "q1reb" || market === "reb") return "reb";
  if (market === "q1ast" || market === "ast") return "ast";
  return null;
}

function meanStat(games: PlayerGameLog[], field: "pts" | "reb" | "ast" | "threes"): number {
  if (!games.length) return 0;
  return (
    games.reduce(
      (s, g) =>
        s + (field === "threes" ? (g.threes ?? 0) : field === "pts" ? coalescePts(g.pts) : g[field]),
      0
    ) /
    games.length
  );
}

function formatLift(
  market: Market,
  lift: number,
  games: number,
  absentName: string,
  beneficiaryName: string
): string {
  const ben = playerLastName(beneficiaryName);
  const absent = playerLastName(absentName);
  const stat =
    market === "3pm"
      ? "3pm"
      : market === "q1pts" || market === "pts"
        ? "pts"
        : market === "q1reb" || market === "reb"
          ? "reb"
          : market === "q1ast" || market === "ast"
            ? "ast"
            : "pts";
  const gamesLabel = games === 1 ? "1 game" : `${games} games`;
  const sign = lift >= 0 ? "+" : "";
  return `If ${absent} sits: ${ben} ${sign}${lift.toFixed(0)} ${stat} in ${gamesLabel} without him`;
}

function primaryUncertaintyTeammate(
  leg: PickLeg,
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  cache?: GameLogCacheFile
): InjuryEntry | null {
  const risks = questionableUsageRisksForLeg({
    leg,
    injuries,
    logsByPlayer,
    cache,
  });
  if (risks[0]?.injury) return risks[0].injury;
  for (const inj of injuries) {
    if (!inj.playerId || inj.playerId === leg.playerId) continue;
    if (inj.teamName !== leg.team) continue;
    if (!isReturnUncertaintyStatus(inj.status, inj)) continue;
    if (isOutOrDoubtful(inj.status)) continue;
    return inj;
  }
  return null;
}

function contingentLiftForTeammate(
  leg: PickLeg,
  teammate: InjuryEntry,
  logsByPlayer: Map<string, PlayerGameLog[]>
): { lift: number; games: number } | null {
  if (!teammate.playerId) return null;
  const field = statField(leg.market);
  if (!field) return null;
  const logs = logsByPlayer.get(leg.playerId) ?? [];
  const samples = absenceSamples(logs, teammate.playerId, logsByPlayer);
  if (!samples?.without.length) return null;
  const withoutMean = meanStat(samples.without, field);
  const withMean = samples.with.length ? meanStat(samples.with, field) : withoutMean;
  const lift = withoutMean - withMean;
  const min = field === "pts" ? 0.5 : 0.35;
  if (lift + 1e-9 < min) return null;
  return { lift, games: samples.without.length };
}

/** Build-time grey contingent line from with/without samples (injuries-tab style). */
export function teammateContingentBuildReasonForLeg(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): string | null {
  const relies = legReliesOnTeammateAbsence(input.leg, input.injuries, input.logsByPlayer);
  let best: { teammate: InjuryEntry; lift: number; games: number } | null = null;

  const ranked = relies
    ? [
        primaryUncertaintyTeammate(
          input.leg,
          input.injuries,
          input.logsByPlayer,
          input.cache
        ),
      ]
    : input.injuries.filter(
        (inj) =>
          inj.playerId &&
          inj.playerId !== input.leg.playerId &&
          inj.teamName === input.leg.team &&
          isReturnUncertaintyStatus(inj.status, inj) &&
          !isOutOrDoubtful(inj.status)
      );

  for (const teammate of ranked) {
    if (!teammate?.playerId) continue;
    const measured = contingentLiftForTeammate(
      input.leg,
      teammate,
      input.logsByPlayer
    );
    if (!measured) continue;
    if (!best || measured.lift > best.lift) {
      best = { teammate, lift: measured.lift, games: measured.games };
    }
  }
  if (!best) return null;
  return formatLift(
    input.leg.market,
    best.lift,
    best.games,
    best.teammate.playerName,
    input.leg.playerName
  );
}

export function applyTeammateContingentBuildReasons(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
  /** When set, only these leg ids get contingent lines (e.g. card pool). */
  legIds?: Set<string>;
}): void {
  for (const leg of input.picks) {
    if (input.legIds && !input.legIds.has(leg.id)) continue;
    leg.reasons = (leg.reasons ?? []).filter(
      (r) => !isTeammateContingentBuildReason(r.text) && !isTeammateAngleOffReason(r.text)
    );
    const line = teammateContingentBuildReasonForLeg({
      leg,
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
      cache: input.cache,
    });
    if (!line) continue;
    if ((leg.reasons ?? []).some((r) => r.text === line)) continue;
    leg.reasons.push({ type: "injury", text: line });
  }
}

function injuryByPlayer(
  injuries: InjuryEntry[],
  playerId: string
): InjuryEntry | undefined {
  return injuries.find((i) => i.playerId === playerId);
}

/** Live overlay after publish: Out → green angle confirmation; Available → red angle off. */
export function teammateContingentLiveReasonsForLeg(input: {
  leg: PickLeg;
  liveInjuries: InjuryEntry[];
  injuriesAtTip: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): string[] {
  const hasBuildContingent = (input.leg.reasons ?? []).some((r) =>
    isTeammateContingentBuildReason(r.text)
  );
  const relies = legReliesOnTeammateAbsence(
    input.leg,
    input.liveInjuries,
    input.logsByPlayer
  );
  if (!relies && !hasBuildContingent) {
    return [];
  }
  const teammate = primaryUncertaintyTeammate(
    input.leg,
    input.injuriesAtTip.length ? input.injuriesAtTip : input.liveInjuries,
    input.logsByPlayer,
    input.cache
  );
  if (!teammate?.playerId) return [];
  const atTip = injuryByPlayer(input.injuriesAtTip, teammate.playerId);
  const live = injuryByPlayer(input.liveInjuries, teammate.playerId) ?? atTip;
  if (!live) return [];
  const wasUncertain =
    atTip &&
    isReturnUncertaintyStatus(atTip.status, atTip) &&
    !isOutOrDoubtful(atTip.status);
  if (!wasUncertain) return [];

  if (isOutOrDoubtful(live.status)) {
    const angle = combineTeammateInjuryReasonForMarket(
      input.leg.reasons ?? [],
      input.leg.market
    );
    if (angle) return [angle];
    const build = teammateContingentBuildReasonForLeg({
      leg: input.leg,
      injuries: input.liveInjuries,
      logsByPlayer: input.logsByPlayer,
      cache: input.cache,
    });
    if (build) {
      return [build.replace(/^if .+ sits:\s*/i, `${playerLastName(teammate.playerName)} out → `)];
    }
    return [`${playerLastName(teammate.playerName)} out → angle on`];
  }

  if (live.status === "Available" || live.status === "Probable") {
    return [`${playerLastName(teammate.playerName)} playing — angle off`];
  }
  return [];
}

export function mergeTeammateContingentLiveReasons(
  baseLines: { text: string; injury: boolean; roleRisk: boolean }[],
  leg: PickLeg,
  liveInjuries: InjuryEntry[],
  injuriesAtTip: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  cache?: GameLogCacheFile
): { text: string; injury: boolean; roleRisk: boolean }[] {
  const filtered = baseLines.filter(
    (r) =>
      !isTeammateContingentBuildReason(r.text) &&
      !isTeammateAngleOffReason(r.text) &&
      !(r.injury && isInjuryRedistributionReason(r.text) && /questionable|doubtful/i.test(r.text))
  );
  const live = teammateContingentLiveReasonsForLeg({
    leg,
    liveInjuries,
    injuriesAtTip,
    logsByPlayer,
    cache,
  });
  for (const text of live) {
    filtered.push({
      text,
      injury: !isTeammateAngleOffReason(text),
      roleRisk: isTeammateAngleOffReason(text),
    });
  }
  return filtered.slice(0, 4);
}