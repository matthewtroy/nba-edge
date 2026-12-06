import type { InjuryEntry, PickLeg, SlateGame } from "../types.js";
import { logsForModelRates } from "../baseline.js";
import type { PlayerGameLog } from "../types.js";
import type { GameLogCacheFile } from "../game-log-cache.js";
import { markLegNegativeRuleExcluded } from "./negative-exclusions.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "../injury-match.js";
import {
  buildDefenseRatings,
  defenseRankFor,
  type DefenseRatingsBundle,
} from "../defense-ratings.js";
import { PLAYBOOK_TAG_PREFIX } from "../playbook/apply.js";

export const OPPONENT_SIZE_TAG = "Opponent size";

const REB_MARKETS = new Set(["reb", "q1reb"]);

/** Top-5 fewest reb allowed to position (season): ranks 26–30 of ~30. */
const STIFF_REB_DEFENSE_MIN_RANK = 26;

export type OpponentSizeRebEval = {
  legId: string;
  playerName: string;
  opponent?: string;
  excluded: boolean;
  topReboundersAvailable: boolean;
  stiffDefense: boolean;
  noAngleTag: boolean;
};

function rebPerGame(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let reb = 0;
  for (const g of played) reb += g.reb;
  return reb / played.length;
}

function playerPosition(
  playerId: string,
  picks: PickLeg[],
  cache?: GameLogCacheFile
): string {
  const row = cache?.[playerId];
  if (row?.position) return row.position;
  const leg = picks.find((p) => p.playerId === playerId);
  return (leg as { playerPosition?: string } | undefined)?.playerPosition ?? "F";
}

function opponentTeamId(leg: PickLeg, slate: SlateGame[]): string | undefined {
  const game = slate.find((g) => g.id === leg.gameId);
  if (!game) return undefined;
  if (game.homeTeam === leg.team) return game.awayTeamId;
  if (game.awayTeam === leg.team) return game.homeTeamId;
  return undefined;
}

function opponentLabel(leg: PickLeg, slate: SlateGame[]): string | undefined {
  const game = slate.find((g) => g.id === leg.gameId);
  if (!game) return leg.opponent;
  if (game.homeTeam === leg.team) return game.awayTeam;
  if (game.awayTeam === leg.team) return game.homeTeam;
  return leg.opponent;
}

function defenseBundleFromCache(cache?: GameLogCacheFile): DefenseRatingsBundle | undefined {
  if (!cache || !Object.keys(cache).length) return undefined;
  const playerMeta = new Map<string, { teamId: string; position?: string }>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.teamId) playerMeta.set(id, { teamId: row.teamId, position: row.position });
  }
  if (!playerMeta.size) return undefined;
  return buildDefenseRatings(cache, playerMeta);
}

/** Opponent ranks top-5 in fewest reb allowed to this position (full season). */
function opponentStiffRebMatchup(
  bundle: DefenseRatingsBundle | undefined,
  defendingTeamId: string,
  position: string
): boolean {
  if (!bundle) return false;
  const rank = defenseRankFor(bundle, defendingTeamId, position, "reb", "season");
  return rank != null && rank >= STIFF_REB_DEFENSE_MIN_RANK;
}

/** Leg carries R1–R7 or breaking-angle — never opponent-size excluded. */
export function legHasAbsenceOrAngleTag(leg: PickLeg): boolean {
  const tags = leg.tags ?? [];
  if (tags.includes("breaking-angle")) return true;
  for (const t of tags) {
    if (t.startsWith(PLAYBOOK_TAG_PREFIX)) {
      const play = t.slice(PLAYBOOK_TAG_PREFIX.length);
      if (/^R[1-7]$/.test(play)) return true;
    } else if (/^R[1-7]$/.test(t)) {
      return true;
    }
  }
  return false;
}

function playerAvailable(
  playerId: string,
  playerName: string,
  injuries: InjuryEntry[] | undefined
): boolean {
  if (!injuries?.length) return true;
  const inj = findInjuryForPlayer(injuries, { id: playerId, name: playerName, teamId: "" });
  if (!inj) return true;
  return !isOutOrDoubtful(inj.status);
}

/** Season top-two opp rebounders (by reb/game) are both not Out/Doubtful. */
function opponentTopTwoReboundersAvailable(input: {
  oppTeamId: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
  injuries?: InjuryEntry[];
}): boolean {
  if (!input.cache) return false;
  const scored: { id: string; name: string; rpg: number }[] = [];
  for (const [id, row] of Object.entries(input.cache)) {
    if (row?.teamId !== input.oppTeamId) continue;
    const logs = input.logsByPlayer.get(id) ?? row.logs ?? [];
    const rpg = rebPerGame(logs);
    if (rpg < 0.3) continue;
    const name = row.playerName ?? id;
    scored.push({ id, name, rpg });
  }
  scored.sort((a, b) => b.rpg - a.rpg);
  const topTwo = scored.slice(0, 2);
  if (topTwo.length < 2) return false;
  return topTwo.every((p) => playerAvailable(p.id, p.name, input.injuries));
}

function applyDiscount(leg: PickLeg): void {
  const base = leg.modelProbability ?? leg.probability;
  const discount = leg.line >= 10 ? 0.1 : leg.line >= 7 ? 0.07 : 0.05;
  leg.modelProbability = Math.max(0.03, base - discount);
  leg.probability = Math.max(0.03, (leg.probability ?? base) - discount * 0.85);
  if (!leg.tags.includes(OPPONENT_SIZE_TAG)) leg.tags.push(OPPONENT_SIZE_TAG);
  markLegNegativeRuleExcluded(leg);
}

export function evaluateOpponentSizeRebLeg(input: {
  leg: PickLeg;
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  injuries?: InjuryEntry[];
  cache?: GameLogCacheFile;
  defense?: DefenseRatingsBundle;
}): OpponentSizeRebEval {
  const { leg } = input;
  const defense = input.defense ?? defenseBundleFromCache(input.cache);
  const noAngleTag = !legHasAbsenceOrAngleTag(leg);
  const defId = opponentTeamId(leg, input.slate);
  const pos = playerPosition(leg.playerId, input.picks, input.cache);
  const stiffDefense = defId
    ? opponentStiffRebMatchup(defense, defId, pos)
    : false;
  const topReboundersAvailable = defId
    ? opponentTopTwoReboundersAvailable({
        oppTeamId: defId,
        logsByPlayer: input.logsByPlayer,
        cache: input.cache,
        injuries: input.injuries,
      })
    : false;
  const excluded =
    REB_MARKETS.has(leg.market) &&
    leg.line >= 3 &&
    noAngleTag &&
    topReboundersAvailable &&
    stiffDefense;
  return {
    legId: leg.id,
    playerName: leg.playerName,
    opponent: opponentLabel(leg, input.slate),
    excluded,
    topReboundersAvailable,
    stiffDefense,
    noAngleTag,
  };
}

/** Audit reb legs for opponent-size tagging (after rules applied on picks). */
export function opponentSizeRebAudit(input: {
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  injuries?: InjuryEntry[];
  cache?: GameLogCacheFile;
}): { total: number; tagged: number; rows: OpponentSizeRebEval[] } {
  const defense = defenseBundleFromCache(input.cache);
  const rebLegs = input.picks.filter((p) => REB_MARKETS.has(p.market) && p.line >= 3);
  const rows = rebLegs.map((leg) =>
    evaluateOpponentSizeRebLeg({ ...input, leg, defense })
  );
  const tagged = input.picks.filter(
    (p) => REB_MARKETS.has(p.market) && (p.tags ?? []).includes(OPPONENT_SIZE_TAG)
  ).length;
  return { total: rebLegs.length, tagged, rows: rows.filter((r) => r.excluded) };
}

/**
 * Exclude rebound props only when all evidence gates pass: both opp top rebounders
 * available, stiff positional reb defense, and no absence/playbook angle on the leg.
 */
export function applyOpponentSizeRules(input: {
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  injuries?: InjuryEntry[];
  cache?: GameLogCacheFile;
}): void {
  const defense = defenseBundleFromCache(input.cache);

  for (const leg of input.picks) {
    if (!REB_MARKETS.has(leg.market) || leg.line < 3) continue;
    const ev = evaluateOpponentSizeRebLeg({ ...input, leg, defense });
    if (ev.excluded) applyDiscount(leg);
  }
}