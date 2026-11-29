import type { PickLeg } from "./types.js";
import type { LegAngle } from "./leg-angle.js";
import type { PlayerMinutesForecast } from "./minutes-forecast.js";
import { relativeShareDelta } from "./role-adjusted-projection.js";

export const MINUTES_ANGLE_DELTA = 4;
export const MINUTES_ANGLE_SHARE = 0.15;

export function minutesDeltaAngle(forecast: PlayerMinutesForecast): LegAngle[] {
  const out: LegAngle[] = [];
  const rel = relativeShareDelta(
    forecast.baselineMinutes,
    forecast.forecastMinutes
  );
  const absDelta = Math.abs(forecast.delta);
  const meets = absDelta >= MINUTES_ANGLE_DELTA || Math.abs(rel) >= MINUTES_ANGLE_SHARE;
  if (!meets) return out;

  const chain = forecast.reasonChain[0] ?? `Minutes ${forecast.delta >= 0 ? "+" : ""}${forecast.delta.toFixed(0)} vs baseline`;
  if (forecast.delta >= MINUTES_ANGLE_DELTA || rel >= MINUTES_ANGLE_SHARE) {
    const kind =
      forecast.situation === "return_ramp"
        ? "ROLE"
        : forecast.situation === "absence_beneficiary"
          ? "ABSENCE"
          : "ROLE";
    out.push({
      kind,
      text: chain,
      strength: absDelta >= 7 ? 3 : 2,
      evidence: `forecast ${forecast.baselineMinutes.toFixed(0)}→${forecast.forecastMinutes.toFixed(0)} min`,
    });
  } else if (forecast.delta <= -MINUTES_ANGLE_DELTA) {
    out.push({
      kind: "ROLE",
      text: `Minutes caution: ${forecast.delta.toFixed(0)} min vs baseline`,
      strength: 1,
      evidence: "negative forecast delta",
    });
  }
  return out;
}

export function anglesWithoutPrices(
  picks: PickLeg[],
  forecasts: Map<string, import("./minutes-forecast.js").PlayerMinutesForecast>,
  classify: (leg: PickLeg) => { angles: LegAngle[] }
): { playerName: string; market: string; angleText: string }[] {
  const priced = new Set(
    picks.filter((p) => p.bestPrice != null && p.bestPrice > 1).map((p) => p.playerId)
  );
  const rows: { playerName: string; market: string; angleText: string }[] = [];
  const seen = new Set<string>();
  for (const leg of picks) {
    if (priced.has(leg.playerId)) continue;
    const fc = forecasts.get(leg.playerId);
    if (!fc || Math.abs(fc.delta) < MINUTES_ANGLE_DELTA) continue;
    const angles = classify(leg).angles;
    const fromFc = minutesDeltaAngle(fc);
    const text = angles[0]?.text ?? fromFc[0]?.text;
    if (!text) continue;
    const key = `${leg.playerId}|${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ playerName: leg.playerName, market: leg.market, angleText: text });
  }
  return rows;
}