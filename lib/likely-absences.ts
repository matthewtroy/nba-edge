import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { bestPriceAtMyBookie, myFeedBookies } from "./my-bookies.js";
import type { NewsBeneficiary } from "./absence-angle-engine.js";
import { passesAbsenceRotationGate } from "./starter-eligibility.js";

export type LikelyAbsenceReason = "b2b-rest" | "questionable" | "doubtful" | "minutes-limit";

export type LikelyBeneficiaryPrice = {
  playerId: string;
  playerName: string;
  rung: string;
  bookie?: string;
  price?: number;
  fair?: number;
  evidence: string;
};

export type LikelyAbsence = {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  reasons: LikelyAbsenceReason[];
  detail: string;
  beneficiaries: LikelyBeneficiaryPrice[];
};

export type LikelyPlayer = {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  /** High-usage player. A B2B rest flag only applies to stars. */
  star?: boolean;
  /** Sat a previous back-to-back this season. */
  restedPriorB2B?: boolean;
  minutesLimit?: boolean;
  logs?: PlayerGameLog[];
};

const MARKETS = ["pts", "ast", "reb", "3pm"] as const;

/** Sat one night of an earlier back-to-back (team games on back-to-back days, player missed one). */
export function restedOnPriorBackToBack(
  logs: PlayerGameLog[],
  teamGames: { gameId: string; date: string }[]
): boolean {
  const chrono = [...teamGames].sort((a, b) => a.date.localeCompare(b.date));
  const byId = new Map(logs.map((g) => [g.gameId, g]));
  for (let i = 1; i < chrono.length; i++) {
    const a = Date.parse(chrono[i - 1]!.date.slice(0, 10));
    const b = Date.parse(chrono[i]!.date.slice(0, 10));
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const days = Math.round((b - a) / 86_400_000);
    if (days < 1 || days > 2) continue;
    const playedA = (byId.get(chrono[i - 1]!.gameId)?.minutes ?? 0) >= 1;
    const playedB = (byId.get(chrono[i]!.gameId)?.minutes ?? 0) >= 1;
    if (playedA !== playedB) return true;
  }
  return false;
}

function onSecondNight(slate: SlateGame[], teamId: string): boolean {
  return slate.some(
    (g) =>
      (g.homeTeamId === teamId && g.homeB2B) || (g.awayTeamId === teamId && g.awayB2B)
  );
}

function bestRung(
  picks: PickLeg[],
  playerId: string
): { rung: string; bookie?: string; price?: number; fair?: number } | null {
  const legs = picks.filter(
    (p) => p.playerId === playerId && (MARKETS as readonly string[]).includes(p.market)
  );
  let best: { rung: string; bookie?: string; price?: number; fair?: number; edge: number } | null =
    null;
  for (const leg of legs) {
    let price: number | undefined;
    let bookie: string | undefined;
    for (const name of myFeedBookies()) {
      const p = bestPriceAtMyBookie(leg.bookiePrices, name);
      if (p != null && p > 1 && (price == null || p > price)) {
        price = p;
        bookie = name;
      }
    }
    const fair = leg.fairPrice;
    const edge = price != null && fair > 1 ? price / fair : 0;
    if (!best || edge > best.edge) {
      best = {
        rung: `${leg.market} ${leg.line}+`,
        bookie,
        price,
        fair,
        edge,
      };
    }
  }
  return best;
}

/**
 * Likely absences for the next slate: a star on the second night of a
 * back-to-back who has rested one this season, anyone Questionable or
 * Doubtful, and a minutes limit. Built at official publish Sydney and on each scout pull.
 */
export function likelyAbsences(input: {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  players: LikelyPlayer[];
  beneficiariesFor?: (playerId: string) => NewsBeneficiary[];
  picks?: PickLeg[];
}): LikelyAbsence[] {
  const out: LikelyAbsence[] = [];
  const injuryByPlayer = new Map(input.injuries.map((i) => [i.playerId, i]));
  for (const player of input.players) {
    const reasons: LikelyAbsenceReason[] = [];
    const inj = injuryByPlayer.get(player.playerId);
    const rotationOk =
      !player.logs ||
      passesAbsenceRotationGate(player.logs, { teamId: player.teamId });
    if (rotationOk && inj?.status === "Questionable") reasons.push("questionable");
    if (rotationOk && inj?.status === "Doubtful") reasons.push("doubtful");
    if (player.minutesLimit) reasons.push("minutes-limit");
    if (player.star && player.restedPriorB2B && onSecondNight(input.slate, player.teamId)) {
      reasons.push("b2b-rest");
    }
    if (!reasons.length) continue;
    const beneficiaries = (input.beneficiariesFor?.(player.playerId) ?? []).map((b) => {
      const rung = bestRung(input.picks ?? [], b.playerId);
      return {
        playerId: b.playerId,
        playerName: b.playerName,
        rung: rung?.rung ?? "pts",
        bookie: rung?.bookie,
        price: rung?.price,
        fair: rung?.fair,
        evidence: b.evidence,
      };
    });
    const detail = reasons
      .map((r) => {
        if (r === "b2b-rest") return "second night of a back-to-back, rested one earlier this season";
        if (r === "minutes-limit") return "minutes limit";
        return r;
      })
      .join("; ");
    out.push({
      playerId: player.playerId,
      playerName: player.playerName,
      teamId: player.teamId,
      teamName: player.teamName,
      reasons,
      detail,
      beneficiaries,
    });
  }
  return out;
}

export function isLikelyAbsenceTick(
  _now: Date,
  opts?: { scoutPull?: boolean; atPublish?: boolean }
): boolean {
  return opts?.scoutPull === true || opts?.atPublish === true;
}
