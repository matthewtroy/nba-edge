import fs from "fs";
import path from "path";
import { setAbsenceAngleEngineOverride } from "./absence-angle-config.js";
import { runOfflineSlate } from "./model-calibration-offline.js";
import { playbookLogsByPlayer } from "./point-in-time-audit.js";
import { angleRotationGapCiLines, evaluateAngleRotationGap } from "./angle-coverage-alert.js";
import { buildMultis } from "./multis.js";
import { buildAngleFirstContext } from "./angle-first-official.js";
import { passesFormGuard } from "./form-guard.js";
import { filterPlaybookPool } from "./playbook/apply.js";
import { legL10BandClampDriven } from "./l10-band-clamp.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import type { InjuryEntry, MultiBet, PickLeg, SlateGame } from "./types.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import {
  countGameLogSuspectRowsInSlateL10,
  countInjuryAngleLegs,
  countInjuryAngleRungs,
  countPlaybookR14Legs,
  countPlaybookR14Rungs,
} from "./golden-slate-metrics.js";
import { goldenDataRoot, GOLDEN_SLATE_DATE, GOLDEN_FIXTURE_SUBDIR } from "./golden-slate-paths.js";

export type GoldenSlateResult = {
  date: string;
  fixtureDir: string;
  dataRoot: string;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  multis: MultiBet[];
  notBuilt: import("./types.js").MultiNotBuilt[];
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  metrics: {
    injuryAngleLegs: number;
    injuryAngleRungs: number;
    playbookR14: number;
    playbookR14Rungs: number;
    gameLogSuspectRows: number;
    angleRotationGapError: boolean;
    angleRotationGapDetail: string | null;
    mainPlayBuilt: boolean;
    longshotBuilt: boolean;
    crossGameSgmBuilt: boolean;
    mainPlayAngleLegs: number;
    l10ClampLegsOnCards: number;
    beneficiaryReasonMismatches: number;
  };
};

function loadGoldenInjuries(dataRoot: string): InjuryEntry[] {
  const local = path.join(dataRoot, GOLDEN_SLATE_DATE, "injuries.json");
  return JSON.parse(fs.readFileSync(local, "utf8")) as InjuryEntry[];
}

function loadGoldenCache(dataRoot: string): GameLogCacheFile {
  return JSON.parse(
    fs.readFileSync(path.join(dataRoot, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;
}

export function runGoldenSlateOffline(
  fixtureSubdir = GOLDEN_FIXTURE_SUBDIR
): GoldenSlateResult {
  setAbsenceAngleEngineOverride(true);
  const dataRoot = goldenDataRoot(fixtureSubdir);
  const cache = loadGoldenCache(dataRoot);
  const injuries = loadGoldenInjuries(dataRoot);
  const { picks, slate, multisPayload } = runOfflineSlate(GOLDEN_SLATE_DATE, cache, {
    dataRoot,
    injuries,
  });
  const slateGameIds = new Set(slate.map((g) => g.id));
  const logsByPlayer = playbookLogsByPlayer({
    cache,
    slateDate: GOLDEN_SLATE_DATE,
    slateGameIds,
  });

  const pool = filterPlaybookPool(picks.filter(passesFormGuard));
  const ctx = buildAngleFirstContext({ picks: pool, injuries, logsByPlayer });
  const built = buildMultis(pool, slate.length, 300, 0.08, [], logsByPlayer, slate, ctx);

  const gapLines = angleRotationGapCiLines({
    tipDate: GOLDEN_SLATE_DATE,
    slate,
    picks,
    injuries,
    logsByPlayer,
  });
  const gap = evaluateAngleRotationGap({
    tipDate: GOLDEN_SLATE_DATE,
    slate,
    picks,
    injuries,
    logsByPlayer,
  });

  const cardLegIds = new Set(built.bets.flatMap((b) => b.legs));
  const clampOnCards = picks.filter(
    (p) => legL10BandClampDriven(p) && cardLegIds.has(p.id)
  ).length;

  const main = built.bets.find((b) => b.type === "mainPlay");
  const mainAngleLegs = main
    ? main.legs.filter((id) => {
        const leg = picks.find((p) => p.id === id);
        return leg ? isQualifyingMainPlayAngleLeg(leg) : false;
      }).length
    : 0;

  const officialCardLegIds = new Set(built.bets.flatMap((b) => b.legs));
  let cardAngleLegsMissingInjuryReason = 0;
  for (const id of officialCardLegIds) {
    const leg = picks.find((p) => p.id === id);
    if (!leg) continue;
    if (!(leg.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))) continue;
    const text = leg.reasonLine ?? "";
    if (!/\bout\s*→/i.test(text) && !/\brole change\b/i.test(text)) {
      cardAngleLegsMissingInjuryReason += 1;
    }
  }

  return {
    date: GOLDEN_SLATE_DATE,
    fixtureDir: fixtureSubdir,
    dataRoot,
    slate,
    injuries,
    picks,
    multis: built.bets,
    notBuilt: built.notBuilt,
    logsByPlayer,
    metrics: {
      injuryAngleLegs: countInjuryAngleLegs(picks),
      injuryAngleRungs: countInjuryAngleRungs(picks),
      playbookR14: countPlaybookR14Legs(picks),
      playbookR14Rungs: countPlaybookR14Rungs(picks),
      gameLogSuspectRows: countGameLogSuspectRowsInSlateL10({
        picks,
        logsByPlayer,
        slateGameIds,
      }),
      angleRotationGapError: gapLines.some((l) => l.startsWith("::error::")),
      angleRotationGapDetail: gap?.detail ?? null,
      mainPlayBuilt: Boolean(main),
      longshotBuilt: Boolean(built.bets.find((b) => b.type === "longshot")),
      crossGameSgmBuilt: Boolean(built.bets.find((b) => b.type === "crossGameSgm")),
      mainPlayAngleLegs: mainAngleLegs,
      l10ClampLegsOnCards: clampOnCards,
      beneficiaryReasonMismatches: cardAngleLegsMissingInjuryReason,
    },
  };
}