import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates, perMinuteRates } from "./baseline.js";
import { playerLastName } from "./player-last-name.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { absenceSamples } from "./absence-angle-engine.js";
import { canonicalizeAbsenceHeadline } from "./absence-headline.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";

const CORE = new Set(["pts", "reb", "ast", "3pm"]);

function statKey(market: PickLeg["market"]): "pts" | "reb" | "ast" | "threes" | null {
  if (market === "3pm") return "threes";
  if (market === "pts" || market === "reb" || market === "ast") return market;
  return null;
}

function statLabel(market: PickLeg["market"]): string {
  return market === "3pm" ? "3pm" : market;
}

function perMinuteFromGames(games: PlayerGameLog[], key: "pts" | "reb" | "ast" | "threes"): number {
  const minutes = games.reduce((s, g) => s + Math.max(0, g.minutes), 0);
  if (minutes < 1) return 0;
  const total = games.reduce((s, g) => {
    if (key === "threes") return s + (g.threes ?? 0);
    return s + (key === "pts" ? coalescePts(g.pts) : g[key]);
  }, 0);
  return total / minutes;
}

function absentForLeg(
  leg: PickLeg,
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): { absentId: string; absentLabel: string; without: PlayerGameLog[] } | null {
  const logs = logsByPlayer.get(leg.playerId) ?? [];
  if (!logs.length) return null;
  const headline =
    leg.reasons?.map((r) => r.text).find((t) => /out/i.test(t)) ?? leg.reasonLine ?? "";
  const absentFromText = canonicalizeAbsenceHeadline(headline).match(/^(.+?) out →/i)?.[1];
  const outs = injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      i.playerId &&
      (i.teamName === leg.team || i.teamId === leg.team)
  );
  let best: { absentId: string; absentLabel: string; without: PlayerGameLog[]; n: number } | null =
    null;
  for (const inj of outs) {
    if (
      absentFromText &&
      !headline.includes(inj.playerName) &&
      absentFromText !== playerLastName(inj.playerName)
    ) {
      continue;
    }
    const samples = absenceSamples(logs, inj.playerId!, logsByPlayer);
    const without = samples?.without ?? [];
    if (!best || without.length > best.n) {
      best = {
        absentId: inj.playerId!,
        absentLabel: playerLastName(inj.playerName),
        without,
        n: without.length,
      };
    }
  }
  return best;
}

export function absencePerMinuteSupportLine(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): string | null {
  const { leg } = input;
  if (!CORE.has(leg.market)) return null;
  const hasPlaybook = (leg.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX));
  if (!hasPlaybook) return null;
  const key = statKey(leg.market);
  if (!key) return null;
  const allLogs = logsForModelRates(input.logsByPlayer.get(leg.playerId) ?? []);
  const seasonRates = perMinuteRates(allLogs);
  const season = seasonRates?.[key === "threes" ? "threes" : key] ?? 0;
  const label = statLabel(leg.market);
  const absent = absentForLeg(leg, input.injuries, input.logsByPlayer);
  if (absent && absent.without.length >= 3) {
    const withoutRate = perMinuteFromGames(absent.without, key);
    return `${withoutRate.toFixed(2)} ${label}/min without ${absent.absentLabel} (${season.toFixed(2)} season)`;
  }
  if (season <= 0) return null;
  return `${season.toFixed(2)} ${label}/min (season)`;
}

export function attachAbsencePerMinuteSupportReason(
  leg: PickLeg,
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): void {
  const line = absencePerMinuteSupportLine({ leg, injuries, logsByPlayer });
  if (!line) return;
  if ((leg.reasons ?? []).some((r) => r.text === line)) return;
  const reasons = [...(leg.reasons ?? [])];
  const angleIdx = reasons.findIndex((r) => /out →|out:/i.test(r.text));
  const insertAt = angleIdx >= 0 ? angleIdx + 1 : reasons.length;
  reasons.splice(insertAt, 0, { type: "avg", text: line });
  leg.reasons = reasons.slice(0, 5);
}