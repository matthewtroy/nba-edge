import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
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
import { beneficiaryMinutesCause, causeEndsRiskLine } from "./injury-rise-cause.js";
import { absenceAngleEngineEnabled } from "./absence-angle-config.js";
import { buildBeneficiaryEngineRows } from "./absence-angle-engine.js";

export type StatSplit = {
  label: string;
  missed: number;
  played: number;
  mins: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  fga?: number;
  fg3a?: number;
  usagePct?: number;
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
  causeLine?: string;
  causeWeight?: number;
  riskLine?: string;
};

export function missingBeneficiaryReason(inj: InjuryEntry, seasonMin: number): string | null {
  if (seasonMin < 15) return null;
  if (!isOutOrDoubtful(inj.status) && inj.status !== "Questionable") return null;
  if ((inj.teammateEffects ?? []).some((e) => Math.abs(e.delta) >= 0.3)) return null;
  return "Rotation player (≥15 min) — no measured beneficiaries in pipeline";
}

function avgSplit(games: PlayerGameLog[]): StatSplit {
  const n = games.length;
  if (!n) {
    return {
      label: "n=0",
      missed: 0,
      played: 0,
      mins: 0,
      pts: 0,
      reb: 0,
      ast: 0,
      threes: 0,
      fga: 0,
      fg3a: 0,
    };
  }
  const sum = games.reduce(
    (s, g) => ({
      mins: s.mins + g.minutes,
      pts: s.pts + coalescePts(g.pts),
      reb: s.reb + g.reb,
      ast: s.ast + g.ast,
      threes: s.threes + (g.threes ?? 0),
      fga: s.fga + (g.fga ?? 0),
      fg3a: s.fg3a + (g.fg3a ?? 0),
    }),
    { mins: 0, pts: 0, reb: 0, ast: 0, threes: 0, fga: 0, fg3a: 0 }
  );
  const mins = sum.mins / n;
  return {
    label: `n=${n}`,
    missed: 0,
    played: n,
    mins,
    pts: sum.pts / n,
    reb: sum.reb / n,
    ast: sum.ast / n,
    threes: sum.threes / n,
    fga: sum.fga / n,
    fg3a: sum.fg3a / n,
    usagePct: mins > 0 ? Math.round((sum.fga / n / mins) * 48) : undefined,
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

function minSeasonMinutes(
  id: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): number {
  const logs = logsForModelRates(logsByPlayer.get(id) ?? []);
  return logs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, logs.length);
}

function pushBeneficiaryRow(
  rows: BeneficiaryRow[],
  inj: InjuryEntry,
  benId: string,
  stats: Set<string>,
  input: {
    injuries: InjuryEntry[];
    picks: PickLeg[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIdsByTeam: Map<string, string[]>;
  },
  effects: InjuryEntry["teammateEffects"],
  freshness: AbsenceFreshness,
  teamIds: string[]
): void {
  const pick = input.picks.find((p) => p.playerId === benId);
  const benLogs = input.logsByPlayer.get(benId) ?? [];
  const benName =
    pick?.playerName ?? effects?.find((e) => e.playerId === benId)?.playerName ?? benId;
  const split = withWithoutSplits(benLogs, inj.playerId, input.logsByPlayer, teamIds);
  const projected = !split?.without.played;
  const bestPick =
    pick ??
    input.picks
      .filter((p) => p.playerId === benId)
      .sort((a, b) => (b.bestPrice ?? 0) - (a.bestPrice ?? 0))[0];
  const quote = legBestMyBookieQuote(bestPick?.bookiePrices);
  const cause = beneficiaryMinutesCause({
    beneficiaryId: benId,
    beneficiaryName: benName,
    teamId: inj.teamId,
    injuries: input.injuries,
    logs: benLogs,
  });
  const risk = causeEndsRiskLine({
    injured: inj,
    beneficiaryName: benName,
    beneficiaryLogs: benLogs,
    injuries: input.injuries,
  });
  rows.push({
    injuryPlayerId: inj.playerId,
    injuryPlayerName: inj.playerName,
    teamName: inj.teamName,
    beneficiaryId: benId,
    beneficiaryName: benName,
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
    causeLine: cause?.line,
    causeWeight: cause?.weight,
    riskLine: risk,
  });
}

export function buildBeneficiaryRowsForInjury(
  inj: InjuryEntry,
  input: {
    injuries: InjuryEntry[];
    picks: PickLeg[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIdsByTeam: Map<string, string[]>;
  }
): BeneficiaryRow[] {
  const seasonMin = minSeasonMinutes(inj.playerId, input.logsByPlayer);
  const eligible =
    (isOutOrDoubtful(inj.status) && seasonMin >= 15) || inj.status === "Questionable";
  if (!eligible) return [];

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
  const rows: BeneficiaryRow[] = [];
  for (const [benId, stats] of statsByPlayer) {
    pushBeneficiaryRow(rows, inj, benId, stats, input, effects, freshness, teamIds);
  }
  void freshnessTag;
  void shrinkWithSample;
  void projectedMinutes;
  return rows;
}

export function buildInjuryBeneficiaryRows(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
}): BeneficiaryRow[] {
  if (absenceAngleEngineEnabled()) {
    const engine = buildBeneficiaryEngineRows({
      injuries: input.injuries,
      picks: input.picks,
      logsByPlayer: input.logsByPlayer,
      teamPlayerIdsByTeam: input.teamPlayerIdsByTeam,
      rootDir: input.rootDir,
      slateDate: input.slateDate,
    });
    const rows: BeneficiaryRow[] = [];
    for (const e of engine.slice(0, 40)) {
      const inj = input.injuries.find(
        (i) => e.absentIds.includes(i.playerId) || e.absentLabels.some((l) => i.playerName.includes(l))
      );
      if (!inj) continue;
      const pick = input.picks.find((p) => p.playerId === e.beneficiaryId);
      rows.push({
        injuryPlayerId: inj.playerId,
        injuryPlayerName: inj.playerName,
        teamName: inj.teamName,
        beneficiaryId: e.beneficiaryId,
        beneficiaryName: e.beneficiaryName,
        risingStats: e.plays.includes("R2")
          ? ["reb"]
          : e.plays.includes("R3")
            ? ["pts", "3pm"]
            : e.plays.includes("R4")
              ? ["ast"]
              : ["pts"],
        freshness: playbookAbsenceFreshnessForPlayer(
          input.logsByPlayer.get(inj.playerId) ?? [],
          teamGamesChronological(
            input.logsByPlayer,
            input.teamPlayerIdsByTeam.get(inj.teamId) ?? []
          )
        ),
        projected: e.lifts.withoutN < 2,
        causeLine: e.reasonLine,
        causeWeight: e.strength / 100,
        bestLine: pick
          ? { market: pick.market, line: pick.line, bookie: pick.bestBookie, price: pick.bestPrice }
          : undefined,
        legId: pick?.id,
        fair: pick ? edgeFairPrice(pick) : undefined,
        edgePct:
          pick?.bestPrice && pick.bestPrice > 1 && pick
            ? Math.round(((pick.bestPrice / edgeFairPrice(pick) - 1) * 100) * 10) / 10
            : undefined,
      });
    }
    if (rows.length) return rows.sort((a, b) => (b.causeWeight ?? 0) - (a.causeWeight ?? 0));
  }
  const rows: BeneficiaryRow[] = [];
  for (const inj of input.injuries) {
    rows.push(...buildBeneficiaryRowsForInjury(inj, input));
  }
  return rows.sort((a, b) => (b.edgePct ?? 0) - (a.edgePct ?? 0));
}