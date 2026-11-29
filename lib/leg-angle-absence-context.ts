import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import type { LegAngle } from "./leg-angle.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import { measuredSplitEffect, resolveOutInjuries } from "./injury-combine-measured.js";
import { recentFormAlreadyWithout } from "./injury-measured-window.js";
import { teammateReturnProbability } from "./role-risk.js";
import { isOutOrDoubtful } from "./injury-match.js";
import {
  combineTeammateInjuryReasonForMarket,
  injuryReasonForMarket,
  isInjuryRedistributionReason,
  formatInjuryReasonLine,
} from "./injury-reason.js";
import { normalizeLegReasons } from "./leg-reason-types.js";
import type { LegReason } from "./leg-reason-types.js";
import {
  logsForModelRates,
  perMinuteRates,
  projectedMinutes,
  projectBaseline,
} from "./baseline.js";
import type { PlayerProfile } from "./types.js";
import { playerLastName } from "./player-last-name.js";

export type MeasuredStat = "pts" | "reb" | "ast";


export function meaningfulAbsenceUplift(
  market: PickLeg["market"],
  boost: number,
  line: number
): boolean {
  if (market === "3pm") return boost >= 0.5;
  const stat = market.replace(/^q1/, "") as MeasuredStat | "3pm";
  if (stat === "pts" || market === "q1pts") {
    return boost >= 2 || (line > 0 && boost / line >= 0.1);
  }
  if (stat === "reb" || market === "q1reb") {
    return boost >= 1 || (line > 0 && boost / line >= 0.1);
  }
  if (stat === "ast" || market === "q1ast") {
    return boost >= 1 || (line > 0 && boost / line >= 0.1);
  }
  return boost >= 1;
}

function injuryWeight(status: InjuryEntry["status"]): number {
  if (status === "Out") return 1;
  if (status === "Doubtful") return 1 - (teammateReturnProbability("Doubtful") ?? 0.25);
  if (status === "Questionable") return 1 - (teammateReturnProbability("Questionable") ?? 0.5);
  if (status === "Probable") return 1 - (teammateReturnProbability("Probable") ?? 0.75);
  return 0;
}

function marketToMeasured(market: PickLeg["market"]): MeasuredStat | null {
  if (market === "pts" || market === "q1pts") return "pts";
  if (market === "reb" || market === "q1reb") return "reb";
  if (market === "ast" || market === "q1ast") return "ast";
  return null;
}

function pushAngle(out: LegAngle[], angle: LegAngle): void {
  const key = `${angle.kind}:${angle.text.toLowerCase()}`;
  if (out.some((a) => `${a.kind}:${a.text.toLowerCase()}` === key)) return;
  out.push(angle);
}

function projectedForLogs(logs: PlayerGameLog[]) {
  const rate = perMinuteRates(logs);
  if (!rate) return null;
  const mins = projectedMinutes(logsForModelRates(logs));
  return projectBaseline(rate, mins);
}

function teamInjuriesForLeg(leg: PickLeg, injuries: InjuryEntry[]): InjuryEntry[] {
  return injuries.filter(
    (i) =>
      i.teamName === leg.team &&
      (!i.gameId || i.gameId === leg.gameId) &&
      (i.status === "Out" ||
        i.status === "Doubtful" ||
        i.status === "Questionable" ||
        i.status === "Probable")
  );
}

function profilesFromPicks(
  picks: PickLeg[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  team: string
): PlayerProfile[] {
  const seen = new Set<string>();
  const out: PlayerProfile[] = [];
  for (const p of picks) {
    if (p.team !== team || seen.has(p.playerId)) continue;
    seen.add(p.playerId);
    const logs = logsByPlayer.get(p.playerId) ?? [];
    out.push({
      id: p.playerId,
      name: p.playerName,
      teamId: "",
      teamName: p.team,
      position: "",
      headshotUrl: p.headshotUrl ?? "",
      seasonAvgMinutes:
        logs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, logs.length),
      gameLogs: logs,
    });
  }
  return out;
}

/** Same injury + log-absence paths as pipeline; enforces uplift + baked-window dedup. */
export function absenceAnglesFromContext(
  leg: PickLeg,
  ctx: AngleFirstContext,
  reasonAngles: LegAngle[]
): LegAngle[] {
  const reasons = normalizeLegReasons(leg.reasons ?? []);
  const out = [...reasonAngles];

  const combined = combineTeammateInjuryReasonForMarket(reasons, leg.market);
  if (combined) {
    pushAngle(out, {
      kind: "ABSENCE",
      text: combined,
      strength: 3,
      evidence: "teammate-out redistribution",
    });
  } else {
    const injuryLine = injuryReasonForMarket(reasons, leg.market);
    if (injuryLine) {
      pushAngle(out, {
        kind: "ABSENCE",
        text: injuryLine,
        strength: 3,
        evidence: "injury-reason market",
      });
    }
  }

  for (const r of reasons) {
    const boost = parseBoostFromReasonText(r.text, leg.market);
    if (boost != null && meaningfulAbsenceUplift(leg.market, boost, leg.line)) {
      if (/recent form|baked/i.test(r.text)) continue;
      pushAngle(out, {
        kind: "ABSENCE",
        text: formatInjuryReasonLine(r.text),
        strength: 2,
        evidence: "reason-line W/W",
      });
    }
  }

  const injuries = ctx.injuries ?? [];
  const logsByPlayer = ctx.logsByPlayer ?? new Map();
  if (!injuries.length || !logsByPlayer.size) return out;

  const teamInj = teamInjuriesForLeg(leg, injuries);
  if (!teamInj.length) return out;

  const stat = marketToMeasured(leg.market);
  if (!stat) return out;

  const tmLogs = logsByPlayer.get(leg.playerId) ?? [];
  const cur = projectedForLogs(tmLogs);
  const rate = perMinuteRates(tmLogs);
  if (!cur || !rate) return out;

  const teammates = profilesFromPicks(ctx.picks, logsByPlayer, leg.team);
  const gameLogs = new Map(logsByPlayer);
  const outs = teamInj.filter((i) => isOutOrDoubtful(i.status) || i.status === "Questionable");
  const resolved = resolveOutInjuries(
    outs.filter((i) => i.status === "Out"),
    teammates,
    gameLogs,
    teammates
  );

  for (const inj of teamInj) {
    const w = injuryWeight(inj.status);
    if (w < 0.05) continue;
    let resolvedOut = resolved.find((r) => r.profile.id === inj.playerId);
    if (!resolvedOut && inj.status !== "Out") {
      const profile = teammates.find((p) => p.id === inj.playerId);
      if (!profile) continue;
      const injuredGameIds = new Set<string>(
        (gameLogs.get(inj.playerId) ?? []).map((g: PlayerGameLog) => g.gameId)
      );
      resolvedOut = {
        inj,
        profile,
        gamesWithout: 0,
        injuredGameIds,
      };
    }
    if (!resolvedOut) continue;
    if (
      recentFormAlreadyWithout(
        tmLogs,
        resolvedOut.profile.id,
        resolvedOut.injuredGameIds,
        gameLogs
      )
    ) {
      continue;
    }
    const { effect, n } = measuredSplitEffect(
      tmLogs,
      resolvedOut.injuredGameIds,
      cur,
      stat,
      rate[stat],
      resolvedOut.profile.id,
      gameLogs
    );
    const weighted = effect * w;
    if (n < 1 && inj.status === "Out") continue;
    if (!meaningfulAbsenceUplift(leg.market, weighted, leg.line)) continue;
    const last = playerLastName(inj.playerName ?? resolvedOut.profile.name);
    const status =
      inj.status === "Out"
        ? "out"
        : inj.status === "Questionable"
          ? "questionable"
          : inj.status.toLowerCase();
    pushAngle(out, {
      kind: "ABSENCE",
      text: `${last} ${status} → +${weighted.toFixed(1)} ${stat}`,
      strength: inj.status === "Out" ? 3 : 2,
      evidence: `measured W/W n=${n} w=${w.toFixed(2)}`,
    });
  }

  return out;
}

export function parseBoostFromReasonText(
  text: string,
  market: PickLeg["market"]
): number | null {
  if (!isInjuryRedistributionReason(text)) return null;
  const m =
    text.match(/→\s*\+\s*([\d.]+)\s*(pts|reb|ast|3pm|threes)\b/i) ??
    text.match(/→\s*\+\s*([\d.]+)\s*(pts|reb|ast)\b/i);
  if (!m) return null;
  const stat = m[2]!.toLowerCase();
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  if (market === "3pm" && (stat === "3pm" || stat === "threes")) return val;
  const want = market.replace(/^q1/, "");
  if (stat === want) return val;
  return null;
}