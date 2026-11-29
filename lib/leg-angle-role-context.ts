import type { PickLeg, PlayerGameLog } from "./types.js";
import type { LegAngle } from "./leg-angle.js";
import type { LegReason } from "./leg-reason-types.js";
import { startsInLastFive } from "./starter-eligibility.js";

function roleCausePresent(reasons: LegReason[]): boolean {
  return reasons.some(
    (r) =>
      (r.type === "injury" && /out\s*→|questionable\s*→|without/i.test(r.text)) ||
      /starting|starter|promoted|lineup|coach|return(s|ing)? to|with .+ out/i.test(r.text) ||
      (r.type === "angle" && /role|starter/i.test(r.text))
  );
}

function recentSorted(logs: PlayerGameLog[]): PlayerGameLog[] {
  return [...logs].sort((a, b) => b.date.localeCompare(a.date));
}

/** ROLE when starter shift in last 3 or minutes +4 vs season with linked cause. */
export function roleAnglesFromContext(
  leg: PickLeg,
  reasons: LegReason[],
  logs: PlayerGameLog[] | undefined,
  existing: LegAngle[]
): LegAngle[] {
  if (reasons.some((r) => r.type === "roleRisk" || /^role risk:/i.test(r.text))) {
    return existing;
  }
  if (!roleCausePresent(reasons)) return existing;

  const out = [...existing];
  const push = (text: string, evidence: string) => {
    const key = `ROLE:${text.toLowerCase()}`;
    if (out.some((a) => `${a.kind}:${a.text.toLowerCase()}` === key)) return;
    out.push({ kind: "ROLE", text, strength: 2, evidence });
  };

  for (const r of reasons) {
    if (r.type === "tracking" && /more shots|fga|potential ast|3pa|usage/i.test(r.text)) {
      push(r.text, "usage tracking");
    }
    if (r.type === "angle" && /role|starter/i.test(r.text)) {
      push(r.text, "angle tag");
    }
    if (r.type === "min" && /^playing more:|^minutes up:/i.test(r.text)) {
      push(r.text, "minutes with cause");
    }
  }

  if (!logs?.length) return out;
  const sorted = recentSorted(logs);
  const last3 = sorted.slice(0, 3);
  const last3Min = last3.reduce((s, g) => s + g.minutes, 0) / Math.max(1, last3.length);
  const seasonMin =
    sorted.reduce((s, g) => s + g.minutes, 0) / Math.max(1, sorted.length);
  if (last3Min >= seasonMin + 4 && roleCausePresent(reasons)) {
    push(
      `Minutes up: ${Math.round(last3Min)} last 3 (${Math.round(seasonMin)} season)`,
      "minutes trend + cause"
    );
  }

  const last3Starts = last3.filter((g) =>
    g.started === true ? true : g.started === false ? false : g.minutes >= 20
  ).length;
  const priorStarts = sorted.slice(3, 8);
  const priorStartRate =
    priorStarts.filter((g) =>
      g.started === true ? true : g.started === false ? false : g.minutes >= 20
    ).length / Math.max(1, priorStarts.length);

  const projectedStarter =
    leg.starter === true ||
    leg.starterEligible === true ||
    (leg.projectedMinutes ?? 0) >= 24;
  if (
    projectedStarter &&
    last3Starts >= 2 &&
    priorStartRate < 0.5 &&
    startsInLastFive(sorted) >= 3
  ) {
    push("Starter role last 3 games (linked lineup/absence)", "starter flag shift");
  }

  return out;
}