import type { PlaybookPlayId } from "./playbook/types.js";
import { runAbsenceAngleStep11SlateLoop } from "./absence-angle-step11-backtest.js";
import type { Step11ScoredLeg } from "./absence-angle-step11-scored-legs.js";

export type Step11MetricRow = {
  label: string;
  legs: number;
  hits: number;
  hitRate: number;
  impliedFromPrice: number;
  roi: number;
};

export type Step11CalibrationReport = {
  slateCount: number;
  legacyPooled: Step11MetricRow;
  enginePooled: Step11MetricRow;
  engineByStrengthBand: Step11MetricRow[];
  engineTopLikeLegacy: Step11MetricRow;
  legacyTopLikeLegacy: Step11MetricRow;
  engineTopThirdBreakdowns: {
    byPlay: Step11MetricRow[];
    byStat: Step11MetricRow[];
    byPrice: Step11MetricRow[];
    byWithoutSample: Step11MetricRow[];
    byFreshness: Step11MetricRow[];
  };
  rolloutGate: {
    passed: boolean;
    minStrength: number | null;
    minWithoutGames: number | null;
    filteredLegs: number;
    filteredRoi: number;
    legacyRoi: number;
    positiveSegments: string[];
  };
  leakageNotes: string[];
};

const ENGINE_PLAYS = new Set<PlaybookPlayId>(["R1", "R2", "R3", "R4"]);
const LEGACY_PLAYS = new Set<PlaybookPlayId>(["R2", "R3", "R4"]);

export function aggregateStep11Legs(
  legs: Step11ScoredLeg[],
  label: string
): Step11MetricRow {
  let hits = 0;
  let roi = 0;
  let impliedSum = 0;
  for (const l of legs) {
    if (l.hit) hits += 1;
    roi += l.profit;
    impliedSum += 1 / l.price;
  }
  const n = legs.length;
  return {
    label,
    legs: n,
    hits,
    hitRate: n ? hits / n : 0,
    impliedFromPrice: n ? impliedSum / n : 0,
    roi: n ? roi / n : 0,
  };
}

function strengthBand(score: number): string {
  if (score < 20) return "0–20";
  if (score < 40) return "20–40";
  if (score < 60) return "40–60";
  if (score < 80) return "60–80";
  return "80–100";
}

function priceSlice(price: number): string {
  if (price < 2) return "$1.50–2";
  if (price < 3) return "$2–3";
  return "$3–5";
}

function withoutSlice(n: number | null): string {
  if (n == null) return "unknown";
  if (n === 2) return "2";
  if (n <= 4) return "3–4";
  return "5+";
}

function statSlice(market: string): string {
  if (market === "3pm") return "3pm";
  if (market === "pts" || market === "reb" || market === "ast") return market;
  return market;
}

/** Minimum legs for optional slice threshold scan (rollout no longer requires volume gate). */
export const STEP11_ROLLOUT_MIN_LEGS = 50;

export function findRolloutThreshold(input: {
  engineLegs: Step11ScoredLeg[];
  legacyRoi: number;
}): Step11CalibrationReport["rolloutGate"] {
  const positiveSegments: string[] = [];
  const bands = ["0–20", "20–40", "40–60", "60–80", "80–100"];
  for (const b of bands) {
    const subset = input.engineLegs.filter((l) => strengthBand(l.strength) === b);
    const m = aggregateStep11Legs(subset, b);
    if (m.legs >= 50 && m.roi > 0) {
      positiveSegments.push(`strength ${b}: ${(m.roi * 100).toFixed(1)}% ROI (n=${m.legs})`);
    }
  }

  let best: Step11CalibrationReport["rolloutGate"] = {
    passed: false,
    minStrength: null,
    minWithoutGames: null,
    filteredLegs: 0,
    filteredRoi: 0,
    legacyRoi: input.legacyRoi,
    positiveSegments,
  };

  for (const minStrength of [0, 30, 40, 50, 60, 70]) {
    for (const minWithout of [2, 3, 4, 5]) {
      const filtered = input.engineLegs.filter(
        (l) => l.strength >= minStrength && (l.withoutN ?? 0) >= minWithout
      );
      const m = aggregateStep11Legs(filtered, "gate");
      if (m.legs > best.filteredLegs) {
        best = {
          ...best,
          filteredLegs: m.legs,
          filteredRoi: m.roi,
          minStrength: minStrength,
          minWithoutGames: minWithout,
        };
      }
      if (m.legs >= STEP11_ROLLOUT_MIN_LEGS && m.roi + 1e-9 >= input.legacyRoi && m.legs >= 100) {
        best = {
          passed: true,
          minStrength,
          minWithoutGames: minWithout,
          filteredLegs: m.legs,
          filteredRoi: m.roi,
          legacyRoi: input.legacyRoi,
          positiveSegments,
        };
      }
    }
  }

  return best;
}

function breakdown(
  legs: Step11ScoredLeg[],
  key: (l: Step11ScoredLeg) => string
): Step11MetricRow[] {
  const groups = new Map<string, Step11ScoredLeg[]>();
  for (const l of legs) {
    const k = key(l);
    const arr = groups.get(k) ?? [];
    arr.push(l);
    groups.set(k, arr);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => aggregateStep11Legs(v, k));
}

export function runStep11Calibration(dataRoot: string): Step11CalibrationReport {
  const { engineLegs, legacyLegs, slateDates } = runAbsenceAngleStep11SlateLoop({
    dataRoot,
    baselineBuckets: [],
  });

  const legacyPooled = aggregateStep11Legs(
    legacyLegs.filter((l) => LEGACY_PLAYS.has(l.play)),
    "Legacy R2–R4"
  );
  const enginePooled = aggregateStep11Legs(
    engineLegs.filter((l) => ENGINE_PLAYS.has(l.play)),
    "Engine R1–R4"
  );

  const engineByStrengthBand = breakdown(
    engineLegs.filter((l) => ENGINE_PLAYS.has(l.play)),
    (l) => strengthBand(l.strength)
  ).sort((a, b) => a.label.localeCompare(b.label));

  const engineSorted = [...engineLegs.filter((l) => ENGINE_PLAYS.has(l.play))].sort(
    (a, b) => b.strength - a.strength
  );
  const legacySorted = [...legacyLegs.filter((l) => LEGACY_PLAYS.has(l.play))].sort(
    (a, b) => b.strength - a.strength
  );
  const nEngineLike = Math.min(1315, engineSorted.length);
  const nLegacyLike = Math.min(1315, legacySorted.length);
  const engineTopLikeLegacy = aggregateStep11Legs(
    engineSorted.slice(0, nEngineLike),
    `Engine top ${nEngineLike}`
  );
  const legacyTopLikeLegacy = aggregateStep11Legs(
    legacySorted.slice(0, nLegacyLike),
    `Legacy top ${nLegacyLike}`
  );

  const topThirdN = Math.max(1, Math.ceil(engineSorted.length / 3));
  const topThird = engineSorted.slice(0, topThirdN);

  const engineTopThirdBreakdowns = {
    byPlay: breakdown(topThird, (l) => l.play),
    byStat: breakdown(topThird, (l) => statSlice(l.market)),
    byPrice: breakdown(topThird, (l) => priceSlice(l.price)),
    byWithoutSample: breakdown(topThird, (l) => withoutSlice(l.withoutN)),
    byFreshness: breakdown(topThird, (l) => {
      const f = l.freshness ?? "unknown";
      return f === "NEW" ? "new absence" : f === "ESTABLISHED" ? "established" : "unknown";
    }),
  };

  const rolloutGate = findRolloutThreshold({
    engineLegs: engineLegs.filter((l) => ENGINE_PLAYS.has(l.play)),
    legacyRoi: legacyPooled.roi,
  });
  for (const row of [
    ...engineTopThirdBreakdowns.byPrice,
    ...engineTopThirdBreakdowns.byPlay,
  ]) {
    if (row.legs >= 20 && row.roi > 0) {
      rolloutGate.positiveSegments.push(
        `top-third ${row.label}: ${(row.roi * 100).toFixed(1)}% ROI (n=${row.legs})`
      );
    }
  }

  const leakageNotes = [
    "PIT game logs: `lib/point-in-time-audit.ts` `filterLogsPointInTime` (L14–23) drops on-slate game ids and dates ≥ slate; `buildPitLogsMap` (L67–76) scopes cache per slate.",
    "Step-11 calibration passes pit-scoped logs into `applyPlaybookTagsOffline`, `computeVolumeLifts`, and `computeLegStrength` (`lib/absence-angle-step11-backtest.ts`).",
    "Without/with splits: `withoutGamesForSingleAbsent` in `lib/absence-angle-engine.ts` (L99–107) on logs visible only before slate tip.",
    "Absence freshness tags use consecutive missed games from team schedule built from the same PIT map (`lib/playbook/new-absence.ts` L12–22, L50–56).",
  ];

  return {
    slateCount: slateDates.length,
    legacyPooled,
    enginePooled,
    engineByStrengthBand,
    engineTopLikeLegacy,
    legacyTopLikeLegacy,
    engineTopThirdBreakdowns,
    rolloutGate,
    leakageNotes,
  };
}
