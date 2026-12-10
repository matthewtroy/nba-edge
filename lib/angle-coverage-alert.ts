import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import {
  rotationOutReasonsForAngleGap,
  seasonUsageShare,
} from "./starter-eligibility.js";
import { logsForModelRates, projectedMinutes } from "./baseline.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import { alignInjuryEntriesToSlateRoster } from "./injury-roster-align.js";
import { buildSplitBeneficiaryRowsForInjury } from "./injury-split-beneficiaries.js";

export function resolveTeamNameForInjury(
  inj: InjuryEntry,
  picks: PickLeg[],
  slate: SlateGame[]
): string {
  if (inj.teamName?.trim()) return inj.teamName.trim();
  const byPick = picks.find((p) => p.playerId === inj.playerId);
  if (byPick?.team) return byPick.team;
  for (const g of slate) {
    if (inj.teamId && g.homeTeamId === inj.teamId) return g.homeTeam;
    if (inj.teamId && g.awayTeamId === inj.teamId) return g.awayTeam;
  }
  return "";
}

function teammateLogsFor(
  playerId: string,
  teamId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[][] {
  const mates: PlayerGameLog[][] = [];
  for (const [id, logs] of logsByPlayer) {
    if (id === playerId) continue;
    const onTeam = logs.filter((g) => !g.teamId || g.teamId === teamId);
    if (onTeam.some((g) => g.minutes >= 1)) mates.push(onTeam);
  }
  return mates;
}

export type RotationOutOnGame = {
  playerId: string;
  playerName: string;
  status: string;
  projectedMinutes: number;
  usageShare: number;
  rotationGate: string;
};

export function rotationOutsForGame(input: {
  game: SlateGame;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): RotationOutOnGame[] {
  const teamNames = new Set([input.game.homeTeam, input.game.awayTeam]);
  const outs: RotationOutOnGame[] = [];
  for (const inj of input.injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const team = resolveTeamNameForInjury(inj, input.picks, [input.game]);
    if (!teamNames.has(team)) continue;
    const teamId =
      input.game.homeTeam === team ? input.game.homeTeamId : input.game.awayTeamId;
    const logs = inj.playerId ? (input.logsByPlayer.get(inj.playerId) ?? []) : [];
    const ctx = {
      teamId,
      teammateLogs: inj.playerId
        ? teammateLogsFor(inj.playerId, teamId, input.logsByPlayer)
        : [],
    };
    const reasons = rotationOutReasonsForAngleGap(inj, logs, ctx);
    if (!reasons.length) continue;
    const rateLogs = logsForModelRates(logs);
    outs.push({
      playerId: inj.playerId ?? "",
      playerName: inj.playerName,
      status: inj.status,
      projectedMinutes: projectedMinutes(rateLogs),
      usageShare: seasonUsageShare(logs, ctx),
      rotationGate: reasons.join("+"),
    });
  }
  outs.sort(
    (a, b) =>
      b.projectedMinutes - a.projectedMinutes ||
      b.usageShare - a.usageShare ||
      a.playerName.localeCompare(b.playerName)
  );
  return outs;
}

/** Slate games with ≥1 rotation out (15+ proj min or top-3 usage). */
export function rotationOutGames(input: {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): SlateGame[] {
  return input.slate.filter(
    (g) =>
      rotationOutsForGame({
        game: g,
        injuries: input.injuries,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
      }).length > 0
  );
}

export function countRotationOutGames(input: {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): number {
  return rotationOutGames(input).length;
}

function gameHasRotationOut(
  game: SlateGame,
  injuries: InjuryEntry[],
  picks: PickLeg[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): boolean {
  return (
    rotationOutsForGame({ game, injuries, picks, logsByPlayer }).length > 0
  );
}

const ABSENCE_ANGLE_PLAY = /^playbook:R[1-4]$/;

function isAbsenceAngleTaggedLeg(leg: PickLeg): boolean {
  return (leg.tags ?? []).some((t) => ABSENCE_ANGLE_PLAY.test(t));
}

/** Games with ≥1 absence-angle leg (playbook R1–R4). */
export function absenceAngleTaggedLegsByGame(picks: PickLeg[]): Map<string, number> {
  const byGame = new Map<string, number>();
  for (const leg of picks) {
    if (!isAbsenceAngleTaggedLeg(leg)) continue;
    byGame.set(leg.gameId, (byGame.get(leg.gameId) ?? 0) + 1);
  }
  return byGame;
}

/** Games with ≥1 angle-tagged leg (any playbook tag). */
export function angleTaggedLegsByGame(picks: PickLeg[]): Map<string, number> {
  const byGame = new Map<string, number>();
  for (const leg of picks) {
    const tagged = (leg.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (!tagged) continue;
    byGame.set(leg.gameId, (byGame.get(leg.gameId) ?? 0) + 1);
  }
  return byGame;
}

/** Games with rotation outs but no R1–R4 playbook legs. */
export function gamesMissingAngleTags(input: {
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): SlateGame[] {
  const injuries = alignInjuryEntriesToSlateRoster(input.injuries, input.slate, undefined);
  const tagged = absenceAngleTaggedLegsByGame(input.picks);
  return input.slate.filter(
    (g) =>
      (tagged.get(g.id) ?? 0) === 0 &&
      gameHasRotationOut(g, injuries, input.picks, input.logsByPlayer)
  );
}

export type AngleRotationGapSeverity = "error" | "warn";

export type AngleRotationGapEvaluation = {
  severity: AngleRotationGapSeverity;
  detail: string;
  perGameLines: string[];
  missingGames: SlateGame[];
  rotationOutGameCount: number;
  slateAbsenceAngleLegs: number;
};

const ANGLE_GAP_BLOCK_TAG = "r14_gap";

function formatPerGameWarning(game: SlateGame, outs: RotationOutOnGame[]): string {
  const primary = outs[0];
  const label = `${game.awayTeam}@${game.homeTeam}`;
  if (!primary) return `${label}: ${ANGLE_GAP_BLOCK_TAG}`;
  return `${label}: ${primary.playerName} (${primary.rotationGate}, ${primary.projectedMinutes.toFixed(0)} min, ${(primary.usageShare * 100).toFixed(0)}% usg) · ${ANGLE_GAP_BLOCK_TAG}`;
}

function teamPlayerIdsForGame(
  game: SlateGame,
  teamName: string,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  picks: PickLeg[]
): string[] {
  const teamId = game.homeTeam === teamName ? game.homeTeamId : game.awayTeamId;
  const ids = new Set<string>();
  for (const p of picks) {
    if (p.gameId === game.id && p.team === teamName) ids.add(p.playerId);
  }
  for (const [id, logs] of logsByPlayer) {
    if (logs.some((g) => g.teamId === teamId && g.minutes >= 1)) ids.add(id);
  }
  return [...ids];
}

function r14TagForPlayer(picks: PickLeg[], gameId: string, playerId: string): string | undefined {
  for (const leg of picks) {
    if (leg.gameId !== gameId || leg.playerId !== playerId) continue;
    const tag = (leg.tags ?? []).find((t) => ABSENCE_ANGLE_PLAY.test(t));
    if (tag) return tag;
  }
  return undefined;
}

/**
 * One short diagnostic line per rotation-out game: out player, roster match,
 * best without-sample beneficiary, and R1–R4 tag or blocking gate.
 */
export function rotationOutDiagnosticLines(input: {
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string[] {
  const injuries = alignInjuryEntriesToSlateRoster(input.injuries, input.slate, undefined);
  const nameByPlayer = new Map<string, string>();
  for (const p of input.picks) nameByPlayer.set(p.playerId, p.playerName);
  for (const inj of injuries) {
    if (inj.playerId) nameByPlayer.set(inj.playerId, inj.playerName);
  }
  const lines: string[] = [];
  for (const game of rotationOutGames({
    slate: input.slate,
    injuries,
    picks: input.picks,
    logsByPlayer: input.logsByPlayer,
  })) {
    const label = `${game.awayTeam}@${game.homeTeam}`;
    const outs = rotationOutsForGame({
      game,
      injuries,
      picks: input.picks,
      logsByPlayer: input.logsByPlayer,
    });
    const primary = outs[0];
    if (!primary) {
      lines.push(`rotation-out ${label}: (none) · ${ANGLE_GAP_BLOCK_TAG}`);
      continue;
    }
    const inj =
      injuries.find((i) => i.playerId && i.playerId === primary.playerId) ??
      injuries.find((i) => i.playerName === primary.playerName);
    const team = inj
      ? resolveTeamNameForInjury(inj, input.picks, [game])
      : game.homeTeam;
    const rosterMatch = Boolean(primary.playerId && input.logsByPlayer.has(primary.playerId));
    const logCount = primary.playerId
      ? (input.logsByPlayer.get(primary.playerId) ?? []).length
      : 0;
    let beneficiary = "none";
    let withoutSample = "n=0";
    let tagOrGate = ANGLE_GAP_BLOCK_TAG;
    if (inj?.playerId) {
      const teamIds = teamPlayerIdsForGame(game, team, input.logsByPlayer, input.picks);
      const rows = buildSplitBeneficiaryRowsForInjury(inj, {
        injuries,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: teamIds,
        nameByPlayer,
        max: 1,
      });
      const best = rows[0];
      if (best) {
        beneficiary = `${best.playerName} (${best.line})`;
        withoutSample = `n=${best.sampleGames}`;
        const tag = r14TagForPlayer(input.picks, game.id, best.playerId);
        tagOrGate = tag ?? ANGLE_GAP_BLOCK_TAG;
      } else if ((absenceAngleTaggedLegsByGame(input.picks).get(game.id) ?? 0) > 0) {
        tagOrGate = "playbook:R1-4";
      }
    }
    lines.push(
      `rotation-out ${label}: out=${primary.playerName} (${primary.status}, ${primary.rotationGate})` +
        ` roster=${rosterMatch ? `yes/${logCount}logs` : "no"}` +
        ` best=${beneficiary} without=${withoutSample} tag=${tagOrGate}`
    );
  }
  return lines;
}

export function evaluateAngleRotationGap(input: {
  tipDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): AngleRotationGapEvaluation | null {
  const injuries = alignInjuryEntriesToSlateRoster(input.injuries, input.slate, undefined);
  const rotGames = rotationOutGames({
    slate: input.slate,
    injuries,
    picks: input.picks,
    logsByPlayer: input.logsByPlayer,
  });
  if (!rotGames.length) return null;

  const tagged = absenceAngleTaggedLegsByGame(input.picks);
  const missing = rotGames.filter((g) => (tagged.get(g.id) ?? 0) === 0);
  if (!missing.length) return null;

  const slateAbsenceAngleLegs = input.picks.filter((p) => isAbsenceAngleTaggedLeg(p)).length;
  const perGameLines = missing.map((g) =>
    formatPerGameWarning(
      g,
      rotationOutsForGame({
        game: g,
        injuries,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
      })
    )
  );

  const rotCount = rotGames.length;
  const missCount = missing.length;
  const majorityMissing = missCount / rotCount > 0.5;
  const slateWideZero = slateAbsenceAngleLegs === 0;

  if (slateWideZero || majorityMissing) {
    const labels = missing.map((g) => `${g.awayTeam}@${g.homeTeam}`).join(", ");
    const detail = slateWideZero
      ? `${input.tipDate} rotation outs (${rotCount} games) but zero R1–R4 angle tags slate-wide; gap games: ${labels}`
      : `${input.tipDate} rotation outs but zero R1–R4 tags on ${missCount}/${rotCount} rotation games (>${Math.round(rotCount / 2)}): ${labels}`;
    return {
      severity: "error",
      detail,
      perGameLines,
      missingGames: missing,
      rotationOutGameCount: rotCount,
      slateAbsenceAngleLegs,
    };
  }

  return {
    severity: "warn",
    detail: `${input.tipDate} rotation-angle gap (warning) ${missCount}/${rotCount} rotation games missing R1–R4: ${perGameLines.join(" · ")}`,
    perGameLines,
    missingGames: missing,
    rotationOutGameCount: rotCount,
    slateAbsenceAngleLegs,
  };
}

export function angleRotationGapCiLines(input: {
  tipDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string[] {
  const ev = evaluateAngleRotationGap(input);
  if (!ev) return [];
  const prefix = ev.severity === "error" ? "::error::" : "::warning::";
  return [`${prefix}${ev.detail}`];
}

/** @deprecated Prefer evaluateAngleRotationGap / angleRotationGapCiLines */
export function angleRotationGapAlertLine(input: {
  tipDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string | null {
  const lines = angleRotationGapCiLines(input).filter((l) => l.startsWith("::error::"));
  return lines[0] ?? null;
}

/**
 * Emit ::error:: when a 3+ game slate tags angles in only one game while other
 * games have rotation-relevant outs.
 */
export function angleCoverageAlertLine(input: {
  tipDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string | null {
  if (input.slate.length < 3) return null;
  const injuries = alignInjuryEntriesToSlateRoster(input.injuries, input.slate, undefined);
  const tagged = angleTaggedLegsByGame(input.picks);
  if (tagged.size === 0) return null;
  if (tagged.size > 1) return null;

  const onlyGameId = [...tagged.keys()][0]!;
  const gamesNeeding = input.slate.filter(
    (g) =>
      g.id !== onlyGameId &&
      gameHasRotationOut(g, injuries, input.picks, input.logsByPlayer)
  );
  if (gamesNeeding.length < 1) return null;

  const labels = gamesNeeding
    .map((g) => `${g.awayTeam}@${g.homeTeam}`)
    .join(", ");
  return `::error::${input.tipDate} angle tags only in game ${onlyGameId} but rotation outs in: ${labels}`;
}