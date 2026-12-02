import type { PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { filterLogsPointInTime } from "./point-in-time-audit.js";
import { isOutOrDoubtful } from "./injury-match.js";
import type { InjuryEntry } from "./types.js";

function gameForLeg(slate: SlateGame[], leg: PickLeg): SlateGame | undefined {
  return slate.find((g) => g.id === leg.gameId);
}

function pitLogsForPlayer(
  logs: PlayerGameLog[] | undefined,
  slateDate: string,
  slateGameIds: Set<string>
): PlayerGameLog[] {
  if (!logs?.length) return [];
  return filterLogsPointInTime(logs, slateDate, slateGameIds);
}

function statAtLine(leg: PickLeg, g: PlayerGameLog): boolean {
  const v =
    leg.market === "pts"
      ? g.pts
      : leg.market === "reb"
        ? g.reb
        : leg.market === "ast"
          ? g.ast
          : leg.market === "3pm"
            ? (g.threes ?? 0)
            : null;
  if (v == null) return false;
  return v >= leg.line;
}

export function discoveryContextFamilies(input: {
  leg: PickLeg;
  slate: SlateGame[];
  slateDate: string;
  slateGameIds: Set<string>;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  injuries: InjuryEntry[];
}): string[] {
  const out: string[] = [];
  const game = gameForLeg(input.slate, input.leg);
  if (!game) return out;

  if (opponentAbsenceFamily(input.leg, input.injuries, input.leg.opponent)) {
    out.push("context_matchup");
  }
  if (input.leg.tags.includes("Pecking order block")) {
    out.push("context_pecking_block");
  }

  const total = game.consensusTotal ?? game.total;
  const spread = game.consensusSpread ?? game.spread;
  out.push("context_game_total");
  out.push("context_spread");
  out.push("context_pace");
  out.push("context_rank");

  if (input.leg.team === game.homeTeam) out.push("context_home");
  else if (input.leg.team === game.awayTeam) out.push("context_away");

  const pit = pitLogsForPlayer(
    input.logsByPlayer.get(input.leg.playerId),
    input.slateDate,
    input.slateGameIds
  );
  if (pit.length >= 2) {
    const last = pit[0]!;
    const prev = pit[1]!;
    const d0 = Date.parse(last.date.slice(0, 10));
    const d1 = Date.parse(prev.date.slice(0, 10));
    if (Number.isFinite(d0) && Number.isFinite(d1)) {
      const gap = Math.abs(Math.round((d0 - d1) / 86400000));
      if (gap === 1) out.push("context_b2b");
      if (gap >= 2) out.push("context_rest");
    }
  }

  const sample = pit.slice(0, 12);
  if (sample.length >= 4) {
    const hits = sample.filter((g) => statAtLine(input.leg, g)).length;
    if (hits / sample.length >= 0.55) out.push("form_hit_rate");
  }

  return out;
}

export function opponentAbsenceFamily(
  leg: PickLeg,
  injuries: InjuryEntry[],
  opponentTeam: string
): boolean {
  return injuries.some(
    (i) =>
      isOutOrDoubtful(i.status) &&
      (i.teamName === opponentTeam || i.teamName?.trim() === opponentTeam)
  );
}