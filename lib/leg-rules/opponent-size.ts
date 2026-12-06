import type { InjuryEntry, PickLeg, SlateGame } from "../types.js";
import { logsForModelRates, projectedMinutes } from "../baseline.js";
import type { PlayerGameLog } from "../types.js";
import type { GameLogCacheFile } from "../game-log-cache.js";
import { positionGroup } from "../minutes-position.js";
import { markLegNegativeRuleExcluded } from "./negative-exclusions.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "../injury-match.js";
import { teammateReturnProbability } from "../role-risk.js";
import {
  buildDefenseRatings,
  defenseRankFor,
  type DefenseRatingsBundle,
} from "../defense-ratings.js";

export const OPPONENT_SIZE_TAG = "Opponent size";

const REB_MARKETS = new Set(["reb", "q1reb"]);

function rebPerMin(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let reb = 0;
  let mins = 0;
  for (const g of played.slice(0, 12)) {
    reb += g.reb;
    mins += Math.max(g.minutes, 0.5);
  }
  return mins ? reb / mins : 0;
}

function pPlayTonight(
  playerId: string,
  playerName: string,
  injuries: InjuryEntry[] | undefined
): number {
  if (!injuries?.length) return 1;
  const inj = findInjuryForPlayer(injuries, { id: playerId, name: playerName, teamId: "" });
  if (!inj) return 1;
  if (isOutOrDoubtful(inj.status)) return 0;
  return teammateReturnProbability(inj.status) ?? 1;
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

function isAnchorBig(logs: PlayerGameLog[], position: string): boolean {
  const rpm = rebPerMin(logs);
  const mins = projectedMinutes(logsForModelRates(logs));
  const pos = positionGroup(position);
  const big = pos === "big" || (mins >= 18 && rpm >= 0.18);
  return big && rpm >= 0.12;
}

function rebCompetitionScore(logs: PlayerGameLog[]): number {
  return rebPerMin(logs) * projectedMinutes(logsForModelRates(logs));
}

function opponentTeamId(leg: PickLeg, slate: SlateGame[]): string | undefined {
  const game = slate.find((g) => g.id === leg.gameId);
  if (!game) return undefined;
  if (game.homeTeam === leg.team) return game.awayTeamId;
  if (game.awayTeam === leg.team) return game.homeTeamId;
  return undefined;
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

/** Bottom-10 teams in reb allowed to position = stiffest matchup for rebounders. */
function opponentLimitsRebToPosition(
  bundle: DefenseRatingsBundle | undefined,
  defendingTeamId: string,
  position: string
): boolean {
  if (!bundle) return false;
  const rank = defenseRankFor(bundle, defendingTeamId, position, "reb", "last15");
  return rank != null && rank >= 21;
}

/** Top-tier opponent rebounding night (approx. top-10 primary glass). */
function eliteOpponentGlass(anchorScore: number): boolean {
  return anchorScore >= 9.5;
}

function legHurtByOpponentGlass(
  leg: PickLeg,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  cache: GameLogCacheFile | undefined
): boolean {
  const logs = logsByPlayer.get(leg.playerId) ?? [];
  const pos = playerPosition(leg.playerId, [leg], cache);
  if (positionGroup(pos) === "big") return true;
  if (leg.line >= 8) return true;
  return rebPerMin(logs) >= 0.16;
}

interface OppGlassThreat {
  anchorScore: number;
  anchorBig: boolean;
}

function opponentGlassThreat(input: {
  gameId: string;
  oppTeam: string;
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  injuries?: InjuryEntry[];
  cache?: GameLogCacheFile;
}): OppGlassThreat | null {
  const oppPlayers = input.picks.filter((p) => p.gameId === input.gameId && p.team === input.oppTeam);
  const scored: { score: number; pPlay: number; anchor: boolean }[] = [];
  for (const o of oppPlayers) {
    const logs = input.logsByPlayer.get(o.playerId) ?? [];
    if (!logs.length) continue;
    const pos = playerPosition(o.playerId, input.picks, input.cache);
    const score = rebCompetitionScore(logs);
    if (score < 1.2) continue;
    scored.push({
      score,
      pPlay: pPlayTonight(o.playerId, o.playerName, input.injuries),
      anchor: isAnchorBig(logs, pos),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 2);
  if (!top.length || !top.some((t) => t.anchor)) return null;
  if (top.some((t) => t.pPlay < 0.5)) return null;
  return { anchorScore: top[0]!.score, anchorBig: top.some((t) => t.anchor) };
}

function applyDiscount(leg: PickLeg): void {
  const base = leg.modelProbability ?? leg.probability;
  const discount = leg.line >= 10 ? 0.1 : leg.line >= 7 ? 0.07 : 0.05;
  leg.modelProbability = Math.max(0.03, base - discount);
  leg.probability = Math.max(0.03, (leg.probability ?? base) - discount * 0.85);
  if (!leg.tags.includes(OPPONENT_SIZE_TAG)) leg.tags.push(OPPONENT_SIZE_TAG);
  markLegNegativeRuleExcluded(leg);
}

/** R7 — discount rebound props when opponent still fields a primary big that hurts this leg. */
export function applyOpponentSizeRules(input: {
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  injuries?: InjuryEntry[];
  cache?: GameLogCacheFile;
}): void {
  const defense = defenseBundleFromCache(input.cache);
  const byGame = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = byGame.get(p.gameId) ?? [];
    arr.push(p);
    byGame.set(p.gameId, arr);
  }

  for (const legs of byGame.values()) {
    const teams = [...new Set(legs.map((l) => l.team))];
    if (teams.length < 2) continue;
    for (const team of teams) {
      const opp = teams.find((t) => t !== team);
      if (!opp) continue;
      const threat = opponentGlassThreat({
        gameId: legs[0]!.gameId,
        oppTeam: opp,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
        injuries: input.injuries,
        cache: input.cache,
      });
      if (!threat) continue;

      for (const leg of legs) {
        if (leg.team !== team || !REB_MARKETS.has(leg.market)) continue;
        if (leg.line < 3) continue;
        const defId = opponentTeamId(leg, input.slate);
        const pos = playerPosition(leg.playerId, input.picks, input.cache);
        const limits = defId
          ? opponentLimitsRebToPosition(defense, defId, pos)
          : false;
        const eliteGlass = eliteOpponentGlass(threat.anchorScore);
        const bigClash =
          threat.anchorBig &&
          positionGroup(pos) === "big" &&
          leg.line >= 8;
        if (limits) {
          applyDiscount(leg);
          continue;
        }
        if (bigClash) {
          applyDiscount(leg);
          continue;
        }
        if (eliteGlass && legHurtByOpponentGlass(leg, input.logsByPlayer, input.cache)) {
          applyDiscount(leg);
        }
      }
    }
  }
}