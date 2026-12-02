import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import { logsForModelRates, perMinuteRates, projectBaseline } from "./baseline.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { playerLastName } from "./player-last-name.js";
import { historicalAbsorptionWeights } from "./minutes-forecast.js";
import type { PickLeg } from "./types.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

const MAX_BENEFICIARY_MINUTES = 40;
const MIN_WITHOUT_GAMES = 2;

export type AbsenceProjectionPlayerMeta = {
  absenceAdjusted: boolean;
  withoutSampleGames: number;
  absentLabel: string;
  reasonSnippet: string;
  preStats: ProjectedStats;
};

function teammateAbsentInGame(teammateLogs: PlayerGameLog[], gameId: string): boolean {
  const row = teammateLogs.find((g) => g.gameId === gameId);
  return !row || row.minutes < 10;
}

function absentInGame(logs: PlayerGameLog[], gameId: string): boolean {
  return teammateAbsentInGame(logs, gameId);
}

function positionGroup(pos: string): string {
  const p = (pos ?? "").toUpperCase();
  if (p.includes("C") || p === "PF" || p.includes("F-C")) return "big";
  if (p.includes("G")) return "guard";
  return "wing";
}

function withoutSampleBlendWeight(n: number): number {
  if (n < 2) return 0.25;
  if (n === 2) return 0.35;
  if (n === 3) return 0.55;
  if (n === 4) return 0.7;
  return 0.85;
}

function recentWeightedAvg(
  games: PlayerGameLog[],
  pick: (g: PlayerGameLog) => number
): number {
  if (!games.length) return 0;
  let wSum = 0;
  let vSum = 0;
  const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
  for (let i = 0; i < sorted.length; i++) {
    const w = 1 / (1 + i * 0.12);
    wSum += w;
    vSum += w * pick(sorted[i]!);
  }
  return vSum / Math.max(1e-6, wSum);
}

function perMinuteStat(games: PlayerGameLog[], key: "pts" | "reb" | "ast" | "threes"): number {
  const mins = games.reduce((s, g) => s + Math.max(g.minutes, 0.5), 0);
  if (mins < 1) return 0;
  return games.reduce((s, g) => s + g[key], 0) / mins;
}

function withoutGamesForAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForModelRates(beneficiaryLogs);
  return played.filter((g) =>
    absentIds.every((id) => absentInGame(logsByPlayer.get(id) ?? [], g.gameId))
  );
}

function withGamesForAnyAbsent(
  beneficiaryLogs: PlayerGameLog[],
  absentIds: string[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): PlayerGameLog[] {
  const played = logsForModelRates(beneficiaryLogs);
  return played.filter((g) =>
    absentIds.some((id) => !absentInGame(logsByPlayer.get(id) ?? [], g.gameId))
  );
}

function promotionFromWithout(without: PlayerGameLog[]): boolean {
  if (without.length < 2) return false;
  const recent = [...without].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
  const avgMin = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
  const started = recent.filter(
    (g) => g.started === true || (g.started !== false && g.minutes >= 20)
  ).length;
  return started >= 2 || avgMin >= 28;
}

export type AbsenceProjectionTeamInput = {
  players: PlayerProfile[];
  injuries: InjuryEntry[];
  gameLogsByPlayer: Map<string, PlayerGameLog[]>;
  adjusted: Map<string, ProjectedStats>;
  rates: Map<string, PerMinuteRates>;
  reasons: Map<string, string[]>;
};

export function applyTeamAbsenceProjection(
  input: AbsenceProjectionTeamInput
): Map<string, AbsenceProjectionPlayerMeta> {
  const meta = new Map<string, AbsenceProjectionPlayerMeta>();
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  if (!outs.length) return meta;

  const outIds = outs.map((i) => i.playerId);
  const beneficiaries = input.players.filter((p) => !outIds.includes(p.id));
  if (!beneficiaries.length) return meta;

  const weightByPlayer = new Map<string, number>();
  for (const inj of outs) {
    const w = historicalAbsorptionWeights(
      inj.playerId,
      beneficiaries.map((p) => ({
        playerId: p.id,
        logs: input.gameLogsByPlayer.get(p.id) ?? p.gameLogs,
      })),
      input.gameLogsByPlayer
    );
    for (const [id, lift] of w) {
      weightByPlayer.set(id, (weightByPlayer.get(id) ?? 0) + lift);
    }
  }
  const weightSum = [...weightByPlayer.values()].reduce((s, v) => s + v, 0);
  if (weightSum > 0) {
    for (const [id, w] of weightByPlayer) weightByPlayer.set(id, w / weightSum);
  }

  for (const p of beneficiaries) {
    const cur = input.adjusted.get(p.id);
    const baseRates = input.rates.get(p.id);
    if (!cur || !baseRates || cur.minutes < 8) continue;

    const tmLogs = input.gameLogsByPlayer.get(p.id) ?? p.gameLogs;
    const without = withoutGamesForAbsent(tmLogs, outIds, input.gameLogsByPlayer);
    if (without.length < MIN_WITHOUT_GAMES) continue;

    const withGames = withGamesForAnyAbsent(tmLogs, outIds, input.gameLogsByPlayer);
    const blendW = withoutSampleBlendWeight(without.length);

    const seasonMin = cur.minutes;
    const withoutMin = recentWeightedAvg(without, (g) => g.minutes);
    let newMin = seasonMin * (1 - blendW) + withoutMin * blendW;
    if (promotionFromWithout(without)) {
      newMin = Math.max(newMin, Math.min(withoutMin, MAX_BENEFICIARY_MINUTES));
    }

    const roleShare =
      weightByPlayer.get(p.id) ??
      (1 / Math.max(1, beneficiaries.filter((b) => positionGroup(b.position) === positionGroup(p.position)).length));
    const nOut = outIds.length;
    const multiCap = nOut > 1 ? MAX_BENEFICIARY_MINUTES : MAX_BENEFICIARY_MINUTES;
    const capLift = Math.min(multiCap, seasonMin + (newMin - seasonMin) * (0.5 + 0.5 * roleShare));
    newMin = Math.min(multiCap, Math.max(seasonMin, capLift));

    const seasonRates = baseRates;
    const wPts = perMinuteStat(without, "pts");
    const wReb = perMinuteStat(without, "reb");
    const wAst = perMinuteStat(without, "ast");
    const wThrees = perMinuteStat(without, "threes");
    const blendedRates: PerMinuteRates = {
      pts: seasonRates.pts * (1 - blendW) + wPts * blendW,
      reb: seasonRates.reb * (1 - blendW) + wReb * blendW,
      ast: seasonRates.ast * (1 - blendW) + wAst * blendW,
      threes: seasonRates.threes * (1 - blendW) + wThrees * blendW,
    };

    const preStats: ProjectedStats = { ...cur };
    const projected = projectBaseline(blendedRates, newMin);
    projected.minutes = newMin;

    const moved =
      Math.abs(projected.minutes - preStats.minutes) >= 0.75 ||
      Math.abs(projected.reb - preStats.reb) >= 0.4 ||
      Math.abs(projected.pts - preStats.pts) >= 0.5 ||
      Math.abs(projected.ast - preStats.ast) >= 0.4;

    if (!moved) continue;

    input.adjusted.set(p.id, projected);
    input.rates.set(p.id, blendedRates);

    const primary = outs[0]!;
    const last = playerLastName(primary.playerName) || "Teammate";
    const statForSnippet =
      projected.reb - preStats.reb >= projected.pts - preStats.pts &&
      projected.reb - preStats.reb >= projected.ast - preStats.ast
        ? ("reb" as const)
        : projected.ast - preStats.ast >= projected.pts - preStats.pts
          ? ("ast" as const)
          : ("pts" as const);
    const statVal = projected[statForSnippet];
    const snippet = `${last} out: ${newMin.toFixed(0)} min, ${statVal.toFixed(1)} ${statForSnippet} in ${without.length} games`;

    const arr = input.reasons.get(p.id) ?? [];
    if (!arr.includes(snippet)) arr.unshift(snippet);
    input.reasons.set(p.id, arr);

    meta.set(p.id, {
      absenceAdjusted: true,
      withoutSampleGames: without.length,
      absentLabel: last,
      reasonSnippet: snippet,
      preStats,
    });
  }

  return meta;
}

export function enrichAbsencePlaybookReasons(
  picks: PickLeg[],
  metaByPlayer: Map<string, AbsenceProjectionPlayerMeta>
): void {
  for (const leg of picks) {
    const playTag = leg.tags.find((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
    if (!playTag) continue;
    const play = playTag.slice(PLAYBOOK_TAG_PREFIX.length);
    if (play !== "R1" && play !== "R2" && play !== "R3" && play !== "R4") continue;
    const m = metaByPlayer.get(leg.playerId);
    if (!m?.reasonSnippet) continue;
    const quoted = `"${m.reasonSnippet}"`;
    if (!leg.reasons.some((r) => (typeof r === "string" ? r : r.text) === quoted)) {
      leg.reasons = [{ type: "injury" as const, text: quoted }, ...(leg.reasons ?? [])].slice(0, 5);
    }
    if (leg.reasonLine && !leg.reasonLine.includes(m.reasonSnippet)) {
      leg.reasonLine = `${leg.reasonLine} · ${m.reasonSnippet}`;
    } else if (!leg.reasonLine?.trim()) {
      leg.reasonLine = m.reasonSnippet;
    }
  }
}