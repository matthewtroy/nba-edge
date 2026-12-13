import type { LegReason, Market } from "./types.js";
import { normalizeLegReasons, reasonTexts } from "./leg-reason-types.js";
import { playerLastName } from "./player-last-name.js";

function asTexts(reasons: LegReason[] | string[]): string[] {
  if (!reasons.length) return [];
  if (typeof reasons[0] === "string") return reasons as string[];
  return reasonTexts(normalizeLegReasons(reasons));
}

/** Matches rotation redistribution strings on legs (not matchup/form copy). */
export function isInjuryRedistributionReason(text: string): boolean {
  return (
    /out\s*(?:→|:)|only big left|missing \d+ big|without .+ →/i.test(text) ||
    /(?:questionable|doubtful|probable)\s*→/i.test(text)
  );
}

export function reasonStatMatchesMarket(reason: string, market: Market): boolean {
  if (market === "q1pts" || market === "pts") {
    return /\+[\d.]+\s*pts\b|pts boost/i.test(reason);
  }
  if (market === "q1reb" || market === "reb") {
    return (
      /\+[\d.]+\s*reb\b|only big left|opponent missing|missing \d+ big/i.test(reason)
    );
  }
  if (market === "q1ast" || market === "ast") {
    return /\+[\d.]+\s*ast\b/i.test(reason);
  }
  if (market === "3pm") return false;
  return false;
}

function injuryMarketStat(market: Market): "pts" | "reb" | "ast" | null {
  if (market === "q1pts" || market === "pts") return "pts";
  if (market === "q1reb" || market === "reb") return "reb";
  if (market === "q1ast" || market === "ast") return "ast";
  return null;
}

export function isOpponentBigInjuryLine(text: string): boolean {
  return /without .+ \(/i.test(text) || /only big left/i.test(text);
}

type InjuryBoostPart = { name: string; stat: "pts" | "reb" | "ast"; val: number };

function parseTeammateOutBoost(text: string): InjuryBoostPart | null {
  const m =
    text.match(/^(.+?)\s+out:\s*\+\s*([\d.]+)\s*(pts|reb|ast)\b/i) ??
    text.match(
      /^(.+?)\s+out\s*→\s*(?:reb share\s*)?\+\s*([\d.]+)\s*(pts|reb|ast)\b/i
    ) ??
    text.match(
      /^(.+?)\s+(questionable|doubtful|probable)\s*→\s*\+\s*([\d.]+)\s*(pts|reb|ast)\b/i
    );
  if (!m || isOpponentBigInjuryLine(text)) return null;
  const statIdx = m.length >= 5 ? 4 : 3;
  const valIdx = m.length >= 5 ? 3 : 2;
  const stat = m[statIdx]!.toLowerCase() as InjuryBoostPart["stat"];
  const val = Number(m[valIdx]);
  if (!Number.isFinite(val)) return null;
  return { name: playerLastName(m[1]!.trim()), stat, val };
}

/** Teammate-out boosts for one stat → one line (opponent-big stays separate). */
export function combineTeammateInjuryReasonForMarket(
  reasons: LegReason[] | string[],
  market: Market
): string | undefined {
  const stat = injuryMarketStat(market);
  if (!stat) return undefined;
  const texts = asTexts(reasons)
    .filter(isInjuryRedistributionReason)
    .filter((r) => !/boards shared|voids if out/i.test(r));

  const opponent = texts
    .filter(isOpponentBigInjuryLine)
    .find((r) => reasonStatMatchesMarket(r, market));

  const teammateBoosts = texts
    .filter((r) => !isOpponentBigInjuryLine(r))
    .filter((r) => !/(?:questionable|doubtful|probable)\s*→/i.test(r))
    .filter((r) => !/^role risk:/i.test(r))
    .map(parseTeammateOutBoost)
    .filter((p): p is InjuryBoostPart => p != null && p.stat === stat && p.val > 0);

  if (teammateBoosts.length) {
    teammateBoosts.sort((a, b) => b.val - a.val);
    const total = teammateBoosts.reduce((s, p) => s + p.val, 0);
    const names = teammateBoosts
      .slice(0, 3)
      .map((p) => p.name)
      .join(", ");
    return `${names} out → +${total.toFixed(1)} ${stat}`;
  }
  if (opponent) return formatInjuryReasonLine(opponent);
  return undefined;
}

/** Display copy: `Holmgren out → +7.2 reb` */
export function formatInjuryReasonLine(reason: string): string {
  let r = reason.replace(/boards shared/gi, "").trim();
  r = r.replace(
    /^(.+?)\s+out:\s*\+\s*([\d.]+)\s*(pts|reb|ast)\b/i,
    (_, name, val, stat) => {
      const last = playerLastName(String(name));
      return `${last} out → +${val} ${stat}`;
    }
  );
  r = r.replace(
    /^(.+?)\s+without\s+(.+?)\s*\(([^)]+)\)\s*→\s*\+([\d.]+)\s*(pts|reb|ast)\b/i,
    (_, team, player, pos, val, stat) =>
      `${team.trim()} without ${player.trim()} (${pos.trim()}) → +${val} ${stat}`
  );
  return r.replace(/\s+/g, " ").trim();
}

/** Injury reason that applies to this leg's market (not pts boost on ast leg). */
export function injuryReasonForMarket(
  reasons: LegReason[] | string[],
  market: Market
): string | undefined {
  return combineTeammateInjuryReasonForMarket(reasons, market);
}

/** Teammate injury redistribution that does not apply directly to this leg's stat. */
export function teammateInjuryReasonForLeg(
  reasons: LegReason[] | string[],
  market: Market
): string | undefined {
  const raw = asTexts(reasons)
    .filter(isInjuryRedistributionReason)
    .filter((r) => !/voids if out/i.test(r))
    .find((r) => !reasonStatMatchesMarket(r, market));
  return raw ? formatInjuryReasonLine(raw) : undefined;
}

export function pickPrimaryInjuryReason(
  reasons: LegReason[] | string[],
  market?: Market
): string | undefined {
  if (market) return injuryReasonForMarket(reasons, market);
  return asTexts(reasons).find(isInjuryRedistributionReason);
}

const ABSENCE_HEADLINE_STAT_RE =
  /\bout\s*→.+?(\d+\.\d+)\s+(pts|reb|ast|3pm)\s+in\s+\d+\s+games?/i;

/** Injury/absence copy safe to headline this leg's market. */
export function injuryHeadlineMatchesMarket(text: string, market: Market): boolean {
  const t = text.trim();
  if (!isInjuryRedistributionReason(t)) return false;
  const absence = ABSENCE_HEADLINE_STAT_RE.exec(t);
  if (absence) {
    const stat = absence[2]!.toLowerCase();
    if (market === "q1pts" || market === "pts") return stat === "pts";
    if (market === "q1reb" || market === "reb") return stat === "reb";
    if (market === "q1ast" || market === "ast") return stat === "ast";
    if (market === "3pm") return stat === "3pm";
    return false;
  }
  return reasonStatMatchesMarket(t, market);
}

/** Secondary cross-stat teammate redistribution (never the main headline). */
export function formatCrossStatInjuryAlso(text: string, market: Market): string | undefined {
  const t = text.trim();
  if (!isInjuryRedistributionReason(t)) return undefined;
  if (injuryHeadlineMatchesMarket(t, market)) return undefined;
  const boost = t.match(/\+\s*([\d.]+)\s*(pts|reb|ast)\b/i);
  if (boost) {
    return `also: +${boost[1]} ${boost[2]!.toLowerCase()}`;
  }
  const absence = ABSENCE_HEADLINE_STAT_RE.exec(t);
  if (absence) {
    return `also: ${absence[1]} ${absence[2]} avg without`;
  }
  if (/\bout\s*→/i.test(t)) return `also: ${t.replace(/\s+/g, " ").trim()}`;
  return undefined;
}

/** Pick headline + secondary injury lines for a leg market. */
export function orderedInjuryReasonTexts(
  reasons: LegReason[] | string[],
  market: Market
): string[] {
  const texts = asTexts(reasons).filter(isInjuryRedistributionReason);
  const primary =
    texts.find((t) => injuryHeadlineMatchesMarket(t, market)) ??
    injuryReasonForMarket(reasons, market);
  const out: string[] = [];
  if (primary) out.push(formatInjuryReasonLine(primary));
  for (const t of texts) {
    if (t === primary) continue;
    const also = formatCrossStatInjuryAlso(t, market);
    if (also && !out.includes(also)) out.push(also);
  }
  const cross = teammateInjuryReasonForLeg(reasons, market);
  if (cross) {
    const also = formatCrossStatInjuryAlso(cross, market);
    if (also && !out.includes(also)) out.push(also);
  }
  return out;
}