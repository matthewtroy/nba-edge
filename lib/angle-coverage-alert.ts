import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import {
  passesAbsenceRotationGateForInjury,
  seasonLogsForTeam,
} from "./starter-eligibility.js";
import type { PlayerGameLog } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

function teamNameForInjury(
  inj: InjuryEntry,
  picks: PickLeg[],
  slate: SlateGame[]
): string {
  if (inj.teamName?.trim()) return inj.teamName;
  const byPick = picks.find((p) => p.playerId === inj.playerId);
  if (byPick?.team) return byPick.team;
  for (const g of slate) {
    if (g.homeTeamId === inj.teamId) return g.homeTeam;
    if (g.awayTeamId === inj.teamId) return g.awayTeam;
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

function gameHasRotationOut(
  game: SlateGame,
  injuries: InjuryEntry[],
  picks: PickLeg[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): boolean {
  const teamNames = new Set([game.homeTeam, game.awayTeam]);
  for (const inj of injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const team = teamNameForInjury(inj, picks, [game]);
    if (!teamNames.has(team)) continue;
    const teamId =
      game.homeTeam === team ? game.homeTeamId : game.awayTeamId;
    const logs = inj.playerId ? logsByPlayer.get(inj.playerId) ?? [] : [];
    const ctx = {
      teamId,
      teammateLogs: inj.playerId
        ? teammateLogsFor(inj.playerId, teamId, logsByPlayer)
        : [],
    };
    if (passesAbsenceRotationGateForInjury(inj, logs, ctx)) return true;
    if (
      logs.length > 0 &&
      seasonLogsForTeam(logs, teamId).some((g) => g.minutes >= 20)
    ) {
      return true;
    }
  }
  return false;
}

function gameIdForTeam(team: string, slate: SlateGame[]): string | undefined {
  for (const g of slate) {
    if (g.homeTeam === team || g.awayTeam === team) return g.id;
  }
  return undefined;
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

/** Games with rotation outs but no playbook-tagged legs. */
export function gamesMissingAngleTags(input: {
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): SlateGame[] {
  const tagged = absenceAngleTaggedLegsByGame(input.picks);
  return input.slate.filter(
    (g) =>
      (tagged.get(g.id) ?? 0) === 0 &&
      gameHasRotationOut(g, input.injuries, input.picks, input.logsByPlayer)
  );
}

export function angleRotationGapAlertLine(input: {
  tipDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string | null {
  const missing = gamesMissingAngleTags(input);
  if (!missing.length) return null;
  const labels = missing.map((g) => `${g.awayTeam}@${g.homeTeam}`).join(", ");
  return `::error::${input.tipDate} rotation outs but zero angle tags: ${labels}`;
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
  const tagged = angleTaggedLegsByGame(input.picks);
  if (tagged.size === 0) return null;
  if (tagged.size > 1) return null;

  const onlyGameId = [...tagged.keys()][0]!;
  const gamesNeeding = input.slate.filter(
    (g) =>
      g.id !== onlyGameId &&
      gameHasRotationOut(g, input.injuries, input.picks, input.logsByPlayer)
  );
  if (gamesNeeding.length < 1) return null;

  const labels = gamesNeeding
    .map((g) => `${g.awayTeam}@${g.homeTeam}`)
    .join(", ");
  return `::error::${input.tipDate} angle tags only in game ${onlyGameId} but rotation outs in: ${labels}`;
}