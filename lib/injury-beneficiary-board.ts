import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { projectedMinutes, logsForModelRates } from "./baseline.js";
import {
  playbookAbsenceFreshnessForPlayer,
  freshnessTag,
  type AbsenceFreshness,
} from "./playbook/new-absence.js";
import {
  playerAbsentInGame,
  shrinkWithSample,
  teamGamesChronological,
} from "./teammate-log-absence.js";
import { legBestMyBookieQuote } from "./my-bookies.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { returningTeammateLosers } from "./injury-return-losers.js";

export type StatSplit = {
  label: string;
  missed: number;
  played: number;
  mins: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
};

export type BeneficiaryRow = {
  injuryPlayerId: string;
  injuryPlayerName: string;
  teamName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  risingStats: string[];
  freshness: AbsenceFreshness;
  projected: boolean;
  split?: { without: StatSplit; with: StatSplit };
  bestLine?: { market: string; line: number; bookie?: string; price?: number };
  fair?: number;
  edgePct?: number;
  legId?: string;
  returnLosers?: string[];
};

function avgSplit(games: PlayerGameLog[]): StatSplit {
  const n = games.length;
  if (!n) {
    return { label: "n=0", missed: 0, played: 0, mins: 0, pts: 0, reb: 0, ast: 0, threes: 0 };
  }
  const sum = games.reduce(
    (s, g) => ({
      mins: s.mins + g.minutes,
      pts: s.pts + g.pts,
      reb: s.reb + g.reb,
      ast: s.ast + g.ast,
      threes: s.threes + (g.threes ?? 0),
    }),
    { mins: 0, pts: 0, reb: 0, ast: 0, threes: 0 }
  );
  return {
    label: `n=${n}`,
    missed: 0,
    played: n,
    mins: sum.mins / n,
    pts: sum.pts / n,
    reb: sum.reb / n,
    ast: sum.ast / n,
    threes: sum.threes / n,
  };
}

function withWithoutSplits(
  benLogs: PlayerGameLog[],
  injuredId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): { without: StatSplit; with: StatSplit } | undefined {
  const injLogs = logsByPlayer.get(injuredId) ?? [];
  const teamGames = teamGamesChronological(logsByPlayer, teamPlayerIds);
  const played = logsForModelRates(benLogs);
  const without: PlayerGameLog[] = [];
  const withG: PlayerGameLog[] = [];
  for (const g of played) {
    if (playerAbsentInGame(injLogs, g.gameId)) without.push(g);
    else withG.push(g);
  }
  if (!without.length && !withG.length) return undefined;
  return { without: avgSplit(without), with: avgSplit(withG) };
}

export function buildInjuryBeneficiaryRows(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
}): BeneficiaryRow[] {
  const rows: BeneficiaryRow[] = [];
  const minSeason = (id: string) => {
    const logs = logsForModelRates(input.logsByPlayer.get(id) ?? []);
    return logs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, logs.length);
  };

  for (const inj of input.injuries) {
    const seasonMin = minSeason(inj.playerId);
    const eligible =
      (isOutOrDoubtful(inj.status) && seasonMin >= 15) ||
      inj.status === "Questionable";
    if (!eligible) continue;
    const teamIds = input.teamPlayerIdsByTeam.get(inj.teamId) ?? [];
    const freshness = playbookAbsenceFreshnessForPlayer(
      input.logsByPlayer.get(inj.playerId) ?? [],
      teamGamesChronological(input.logsByPlayer, teamIds)
    );
    const effects = inj.teammateEffects ?? [];
    const statsByPlayer = new Map<string, Set<string>>();
    for (const e of effects) {
      if (e.delta < 0.3) continue;
      const set = statsByPlayer.get(e.playerId) ?? new Set();
      set.add(e.stat === "threes" ? "3pm" : e.stat);
      statsByPlayer.set(e.playerId, set);
    }
    for (const [benId, stats] of statsByPlayer) {
      const pick = input.picks.find((p) => p.playerId === benId);
      const split = withWithoutSplits(
        input.logsByPlayer.get(benId) ?? [],
        inj.playerId,
        input.logsByPlayer,
        teamIds
      );
      const projected = !split?.without.played;
      const bestPick =
        pick ??
        input.picks
          .filter((p) => p.playerId === benId)
          .sort((a, b) => (b.bestPrice ?? 0) - (a.bestPrice ?? 0))[0];
      const quote = legBestMyBookieQuote(bestPick?.bookiePrices);
      rows.push({
        injuryPlayerId: inj.playerId,
        injuryPlayerName: inj.playerName,
        teamName: inj.teamName,
        beneficiaryId: benId,
        beneficiaryName: pick?.playerName ?? effects.find((e) => e.playerId === benId)?.playerName ?? benId,
        risingStats: [...stats],
        freshness,
        projected,
        split,
        bestLine: bestPick
          ? {
              market: bestPick.market,
              line: bestPick.line,
              bookie: quote?.bookie ?? bestPick.bestBookie,
              price: quote?.price ?? bestPick.bestPrice,
            }
          : undefined,
        fair: bestPick ? edgeFairPrice(bestPick) : undefined,
        edgePct:
          bestPick && quote?.price
            ? Math.round(((quote.price / edgeFairPrice(bestPick) - 1) * 100) * 10) / 10
            : undefined,
        legId: bestPick?.id,
        returnLosers: returningTeammateLosers(inj, input.injuries, input.logsByPlayer, teamIds),
      });
    }
    void freshnessTag;
    void shrinkWithSample;
    void projectedMinutes;
  }
  return rows.sort((a, b) => (b.edgePct ?? 0) - (a.edgePct ?? 0));
}