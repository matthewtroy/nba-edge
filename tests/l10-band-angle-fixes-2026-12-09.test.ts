import { execFileSync } from "child_process";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildPitLogsMap } from "../lib/point-in-time-audit";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import { applyLegRules } from "../lib/leg-rules";
import {
  applyModelToLastTenSanityBand,
  hitRateGapViolationCountsByMarket,
  modelHitRateGapViolations,
} from "../lib/model-probability-ladder";
import {
  attachThinWithoutRedistributionReasons,
  formatThinWithoutRedistributionLine,
  isZeroLiftAbsenceHeadline,
  sanitizeZeroLiftAbsenceAngles,
} from "../lib/absence-angle-leg-sanitize";
import { skipL10SanityBandFromPricingCtx } from "../lib/l10-sanity-exempt";
import { syncLegFairTakeAt } from "../lib/fair-price-sync";
import type { PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-09";

function starPtsLogs(): PlayerGameLog[] {
  return Array.from({ length: 10 }, (_, i) => ({
    gameId: `g${i}`,
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    opponent: "X",
    minutes: 34,
    pts: i < 7 ? 24 : 18,
    reb: 8,
    ast: 5,
    threes: 2,
  }));
}

function leg(partial: Partial<PickLeg>): PickLeg {
  return {
    id: "x-pts-20",
    gameId: "g",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Star",
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.29,
    fairPrice: 3.44,
    takeAt: 3.72,
    tags: [],
    reasons: [],
    recentTenVsLine: Array(10).fill("hit").fill("miss", 7),
    ...partial,
  };
}

describe("L10 ±20pp band on star pts", () => {
  it("clamps cold model up toward L10 −20pp (7/10 → floor 50%)", () => {
    const logs = starPtsLogs();
    const clamped = applyModelToLastTenSanityBand(0.29, "pts", 20, logs).p;
    expect(clamped).toBeGreaterThanOrEqual(0.5);
    const probe = leg({ probability: clamped, modelProbability: clamped });
    syncLegFairTakeAt(probe);
    expect(probe.fairPrice).toBe(2);
  });

  it("does not skip band for flat absence headline on star pts", () => {
    const skip = skipL10SanityBandFromPricingCtx({
      reasons: ["McCollum out → Johnson 26.0 pts in 3 games without him (vs 26.0 avg), 35 min"],
    });
    expect(skip).toBe(false);
  });
});

describe("audit reads picks.json L10 ticks", () => {
  it("flags >25pp gap using recentTenVsLine on the leg", () => {
    const bad = leg({
      probability: 0.29,
      recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "hit", "hit", "miss", "miss", "miss"],
    });
    const violations = modelHitRateGapViolations([bad]);
    expect(violations.length).toBeGreaterThan(0);
    const counts = hitRateGapViolationCountsByMarket([bad]);
    expect(counts.pts).toBe(1);
  });

  it("does not exempt legs with flat zero-lift absence copy", () => {
    const bad = leg({
      probability: 0.29,
      tags: [`${PLAYBOOK_TAG_PREFIX}R1`],
      reasons: [
        {
          type: "injury",
          text: "Boozer out → Spencer 18.3 pts in 3 games without him (vs 18.3 avg), 29 min",
        },
      ],
      recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "hit", "hit", "miss", "miss", "miss"],
    });
    expect(isZeroLiftAbsenceHeadline(bad.reasons[0]!.text)).toBe(true);
    const violations = modelHitRateGapViolations([bad]);
    expect(violations.length).toBeGreaterThan(0);
  });
});

describe("zero-lift absence angles", () => {
  it("strips R1–R4 and flat Boozer lines", () => {
    const l = leg({
      playerName: "Cam Spencer",
      tags: [`${PLAYBOOK_TAG_PREFIX}R1`],
      reasonLine: "Boozer out → Spencer 18.3 pts in 3 games without him (vs 18.3 avg), 29 min",
      reasons: [
        {
          type: "injury",
          text: "Boozer out → Spencer 18.3 pts in 3 games without him (vs 18.3 avg), 29 min",
        },
        { type: "form", text: "Avg 14.2 pts last 10 (season 13.8)" },
      ],
    });
    sanitizeZeroLiftAbsenceAngles([l]);
    expect(l.tags.some((t) => /^playbook:R[1-4]$/.test(t))).toBe(false);
    expect((l.reasonLine ?? "").includes("Boozer out →")).toBe(false);
    expect(l.reasons.some((r) => r.text.includes("Boozer out →"))).toBe(false);
  });
});

describe("thin without-sample redistribution line", () => {
  it("formats Jerome → Spencer projected lift", () => {
    const line = formatThinWithoutRedistributionLine({
      absentName: "Ty Jerome",
      beneficiaryName: "Cam Spencer",
      ptsLift: 2.4,
      threesLift: 0.8,
      sampleGames: 2,
    });
    expect(line).toBe("Jerome out → Spencer projected +2.4 pts, +0.8 3PM (2 games + role)");
  });
});

describe("2026-12-09 Johnson/Tatum fairs from data branch", () => {
  it("Johnson pts ladder fairs sit at L10 band after leg rules", () => {
    const bundle = loadDec9();
    const picks = structuredClone(bundle.picks);
    applyLegRules({
      picks,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
      slate: bundle.slate,
      slateDate: SLATE_DATE,
      cache: bundle.cache,
    });
    const johnson = picks.filter((p) => p.playerName === "Jalen Johnson" && p.market === "pts");
    const l20 = johnson.find((p) => p.line === 20);
    expect(l20?.fairPrice).toBe(2);
    expect(l20?.probability).toBe(0.5);
    const violations = modelHitRateGapViolations(picks, bundle.logsByPlayer);
    const jjBad = violations.filter((v) => v.playerName === "Jalen Johnson");
    expect(jjBad.length).toBe(0);
  }, 120_000);
});

function loadDec9() {
  const slate = JSON.parse(
    execFileSync("git", ["show", `origin/data:public/data/${SLATE_DATE}/slate.json`], {
      cwd: REPO,
      encoding: "utf8",
    })
  ) as SlateGame[];
  let injuries = JSON.parse(
    execFileSync("git", ["show", `origin/data:public/data/${SLATE_DATE}/injuries.json`], {
      cwd: REPO,
      encoding: "utf8",
    })
  );
  const picks = JSON.parse(
    execFileSync("git", ["show", `origin/data:public/data/${SLATE_DATE}/picks.json`], {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  ) as PickLeg[];
  const cache = JSON.parse(
    execFileSync("git", ["show", "origin/data:public/data/game-log-cache.json"], {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
  );
  const rosters = JSON.parse(
    execFileSync("git", ["show", "origin/data:public/data/rosters.json"], {
      cwd: REPO,
      encoding: "utf8",
    })
  );
  injuries = alignInjuryEntriesToSlateRoster(injuries, slate, rosters);
  const logsFromCache = new Map<string, PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row && typeof row === "object" && "logs" in row && Array.isArray((row as { logs: PlayerGameLog[] }).logs)) {
      logsFromCache.set(id, (row as { logs: PlayerGameLog[] }).logs);
    }
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    SLATE_DATE,
    new Set(slate.map((g) => g.id))
  );
  return { slate, injuries, picks, cache, logsByPlayer };
}