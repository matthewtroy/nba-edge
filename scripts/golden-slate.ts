#!/usr/bin/env npx tsx
/**
 * Golden slate regression — offline E2E on tests/fixtures/golden/2026-12-11.
 *
 * Same model + card builders as CI/pipeline (runOfflineSlate → buildMultis), network-free.
 * Fixture refresh is separate: scripts/refresh-golden-slate-fixture.ts (manual only).
 */
import { assertGoldenSlate, formatGoldenFailures } from "../lib/golden-slate-assert.js";
import { runGoldenSlateOffline } from "../lib/golden-slate-run.js";
import { GOLDEN_SLATE_DATE } from "../lib/golden-slate-paths.js";

function printMetrics(result: ReturnType<typeof runGoldenSlateOffline>): void {
  const m = result.metrics;
  console.log(`golden slate ${GOLDEN_SLATE_DATE} metrics:`);
  console.log(
    `  injury-angle player-markets (gated): ${m.injuryAngleLegs} · rungs: ${m.injuryAngleRungs}`
  );
  console.log(
    `  playbook R1–R4 player-markets (gated): ${m.playbookR14} · rungs: ${m.playbookR14Rungs}`
  );
  console.log(`  game-log suspect rows (slate L10): ${m.gameLogSuspectRows}`);
  console.log(
    `  cards: mainPlay=${m.mainPlayBuilt} longshot=${m.longshotBuilt} crossGameSgm=${m.crossGameSgmBuilt} mainAngleLegs=${m.mainPlayAngleLegs}`
  );
  console.log(
    `  angle_rotation_gap ERROR: ${m.angleRotationGapError} · l10ClampOnCards: ${m.l10ClampLegsOnCards} · beneficiary mismatches: ${m.beneficiaryReasonMismatches}`
  );
}

function main(): void {
  const result = runGoldenSlateOffline();
  printMetrics(result);
  const failures = assertGoldenSlate(result);
  if (failures.length) {
    console.error(formatGoldenFailures(failures));
    process.exit(1);
  }
  console.log("golden slate OK");
}

main();