import {
  GOLDEN_INJURY_ANGLE_PLAYER_MARKET_FLOOR,
  GOLDEN_PLAYBOOK_R14_PLAYER_MARKET_FLOOR,
} from "./golden-slate-metrics.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { GoldenSlateResult } from "./golden-slate-run.js";

export type GoldenAssertionFailure = {
  id: string;
  message: string;
  expected: string;
  actual: string | number;
};

function fail(
  id: string,
  message: string,
  expected: string,
  actual: string | number
): GoldenAssertionFailure {
  return { id, message, expected, actual };
}

function findAngleLeg(
  picks: GoldenSlateResult["picks"],
  name: string,
  market: string,
  absenteePattern: RegExp
): GoldenSlateResult["picks"][number] | undefined {
  return picks.find(
    (p) =>
      p.playerName === name &&
      p.market === market &&
      (p.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t)) &&
      absenteePattern.test(p.reasonLine ?? "")
  );
}

export function assertGoldenSlate(result: GoldenSlateResult): GoldenAssertionFailure[] {
  const failures: GoldenAssertionFailure[] = [];
  const m = result.metrics;

  if (m.injuryAngleLegs < GOLDEN_INJURY_ANGLE_PLAYER_MARKET_FLOOR) {
    failures.push(
      fail(
        "injury_angle_player_markets",
        "gated injury-angle unique player+market below regression floor",
        `>= ${GOLDEN_INJURY_ANGLE_PLAYER_MARKET_FLOOR} (fixture ~96)`,
        m.injuryAngleLegs
      )
    );
  }
  if (m.playbookR14 < GOLDEN_PLAYBOOK_R14_PLAYER_MARKET_FLOOR) {
    failures.push(
      fail(
        "playbook_r14_player_markets",
        "gated playbook R1–R4 unique player+market below regression floor",
        `>= ${GOLDEN_PLAYBOOK_R14_PLAYER_MARKET_FLOOR} (fixture ~69)`,
        m.playbookR14
      )
    );
  }
  if (m.gameLogSuspectRows > 50) {
    failures.push(
      fail(
        "game_log_suspect_rows",
        "game-log suspect rows in slate L10 windows",
        "<= 50",
        m.gameLogSuspectRows
      )
    );
  }
  if (!m.mainPlayBuilt) {
    failures.push(
      fail("main_play_built", "Main Play card", "built", "not built")
    );
  }
  const longshot = result.multis.find((b) => b.type === "longshot");
  const longNotBuilt = result.notBuilt.find((n) => n.type === "longshot");
  if (longshot) {
    if (longshot.legs.length !== 1) {
      failures.push(
        fail(
          "longshot_single_leg",
          "Longshot card leg count",
          "exactly 1 leg",
          longshot.legs.length
        )
      );
    }
  } else if (!longNotBuilt?.reason?.trim()) {
    failures.push(
      fail(
        "longshot_not_built_reason",
        "Longshot notBuilt",
        "specific reason string",
        longNotBuilt?.reason ?? "missing"
      )
    );
  }
  if (m.crossGameSgmBuilt) {
    failures.push(
      fail("cross_game_sgm_retired", "Cross-Game SGM", "not built (retired)", "built")
    );
  }
  if (m.mainPlayAngleLegs < 2) {
    failures.push(
      fail(
        "main_play_angle_legs",
        "Main Play angle legs",
        ">= 2",
        m.mainPlayAngleLegs
      )
    );
  }
  if (m.angleRotationGapError) {
    failures.push(
      fail(
        "angle_rotation_gap",
        "angle_rotation_gap must not be publish-blocking ERROR",
        "warn or absent",
        m.angleRotationGapDetail ?? "ERROR"
      )
    );
  }
  if (m.l10ClampLegsOnCards > 0) {
    failures.push(
      fail(
        "l10_band_clamp_on_cards",
        "l10BandClampDriven legs must not appear on any card",
        "0 on cards",
        m.l10ClampLegsOnCards
      )
    );
  }
  if (m.beneficiaryReasonMismatches > 0) {
    failures.push(
      fail(
        "beneficiary_reason_mismatch",
        "Published card playbook legs must carry injury absence copy (tab parity)",
        "0 card angle legs without out → / role change",
        m.beneficiaryReasonMismatches
      )
    );
  }

  const hart = findAngleLeg(result.picks, "Josh Hart", "ast", /Anunoby/i);
  if (!hart || !playbookPlayFromLeg(hart)) {
    failures.push(
      fail(
        "hart_ast_anunoby",
        "Josh Hart ast (Anunoby) playbook angle",
        "playbook:R* + reasonLine mentions Anunoby",
        hart ? "missing tag/reason" : "no matching Hart ast leg"
      )
    );
  }

  const embiid = findAngleLeg(result.picks, "Joel Embiid", "ast", /Brown/i);
  if (!embiid || !playbookPlayFromLeg(embiid)) {
    failures.push(
      fail(
        "embiid_ast_brown",
        "Joel Embiid ast (Brown) playbook angle",
        "playbook:R* + reasonLine mentions Brown",
        embiid ? "missing tag/reason" : "no matching Embiid ast leg"
      )
    );
  }

  const hartenstein = findAngleLeg(result.picks, "Isaiah Hartenstein", "reb", /Williams/i);
  if (!hartenstein || !playbookPlayFromLeg(hartenstein)) {
    failures.push(
      fail(
        "hartenstein_reb_williams",
        "Isaiah Hartenstein reb (Williams) playbook angle",
        "playbook:R* + reasonLine mentions Williams",
        hartenstein ? "missing tag/reason" : "no matching Hartenstein reb leg"
      )
    );
  }

  return failures;
}

export function formatGoldenFailures(failures: GoldenAssertionFailure[]): string {
  const lines = [
    "Golden slate regression failed:",
    ...failures.map(
      (f) =>
        `  [${f.id}] ${f.message} — expected ${f.expected}; actual ${f.actual}`
    ),
  ];
  return lines.join("\n");
}