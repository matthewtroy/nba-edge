import type { PickLeg, SlateGame } from "./types.js";
import { gradeLegFromBox, isMilestoneMarket, milestoneRequiredCount } from "./grading.js";
import { milestoneLegProgressLabelForPick } from "./milestone-leg-ui.js";
import { boxStatForMarket } from "./settle-core.js";
import type { BoxLine } from "../scripts/espn-parse.js";
import { isGameFinal, isGameLive } from "./slate-game-ui.js";

export type LiveLegState = "pending" | "live" | "won" | "lost" | "void";

export interface LiveLegView {
  state: LiveLegState;
  actual: number | null;
  line: number;
  /** 0–1 toward clearing the line while still live */
  progress: number | null;
  /** DD/TD category progress copy; overrides generic right label when set */
  progressLabel?: string;
  /** Milestone props: categories needed (2 DD / 3 TD) for progress bar */
  milestoneTarget?: number;
}

function isQ1Market(market: string): boolean {
  return market.startsWith("q1");
}

function milestoneViewExtras(
  leg: PickLeg,
  box: BoxLine | undefined,
  state: LiveLegState,
  actual: number | null
): Pick<LiveLegView, "progressLabel" | "milestoneTarget"> {
  if (!isMilestoneMarket(leg.market)) return {};
  const target = milestoneRequiredCount(leg.market) ?? 2;
  return {
    milestoneTarget: target,
    progressLabel:
      milestoneLegProgressLabelForPick(leg, state, box, actual) ?? undefined,
  };
}

function milestoneCleared(leg: PickLeg, actual: number | null): boolean {
  const need = milestoneRequiredCount(leg.market);
  if (need == null || actual == null) return false;
  return actual >= need;
}

/** True while Q1 counting still matters for q1* markets */
export function q1TrackingOpen(
  game: SlateGame,
  period: number | null,
  statusDetail?: string
): boolean {
  const s = `${game.status} ${statusDetail ?? ""}`.toLowerCase();
  if (isGameFinal(s)) return false;
  if (period != null && period > 1) return false;
  if (s.includes("q2") || s.includes("q3") || s.includes("q4") || s.includes("halftime")) {
    return false;
  }
  return isGameLive(s) || s.includes("q1") || s.includes("1st");
}

export function liveLegView(
  leg: PickLeg,
  game: SlateGame | undefined,
  box: BoxLine | undefined,
  ctx?: { period?: number | null; statusDetail?: string }
): LiveLegView {
  const line = leg.line;
  const base = { line, actual: null as number | null, progress: null as number | null };

  if (!game || (!isGameLive(game.status) && !isGameFinal(game.status))) {
    return { ...base, state: "pending" };
  }

  if (!box) {
    if (isGameFinal(game.status)) return { ...base, state: "pending" };
    return { ...base, state: "live", progress: 0 };
  }

  if (box.minutes <= 0) {
    return { ...base, state: "void", actual: null, progress: null };
  }

  const actual = boxStatForMarket(leg.market, box);

  if (isQ1Market(leg.market)) {
    const q1Open = q1TrackingOpen(game, ctx?.period ?? null, ctx?.statusDetail);
    if (actual != null && actual >= line) {
      return { state: "won", actual, line, progress: 1 };
    }
    if (!q1Open) {
      if (actual == null) {
        return { state: "void", actual: null, line, progress: null };
      }
      const won = actual >= line;
      return { state: won ? "won" : "lost", actual, line, progress: null };
    }
    const progress =
      actual != null && line > 0 ? Math.min(0.99, actual / line) : 0;
    return { state: "live", actual, line, progress };
  }

  if (isMilestoneMarket(leg.market)) {
    const target = milestoneRequiredCount(leg.market)!;
    if (milestoneCleared(leg, actual)) {
      return {
        state: "won",
        actual,
        line,
        progress: 1,
        ...milestoneViewExtras(leg, box, "won", actual),
      };
    }
    if (isGameFinal(game.status)) {
      const graded = gradeLegFromBox(leg, box);
      const state: LiveLegState =
        graded === "void" ? "void" : graded === "hit" ? "won" : "lost";
      return {
        state,
        actual,
        line,
        progress: null,
        ...milestoneViewExtras(leg, box, state, actual),
      };
    }
    const progress =
      actual != null && target > 0 ? Math.min(0.99, actual / target) : 0;
    return {
      state: "live",
      actual,
      line,
      progress,
      milestoneTarget: target,
      ...milestoneViewExtras(leg, box, "live", actual),
    };
  }

  if (actual != null && actual >= line) {
    return { state: "won", actual, line, progress: 1 };
  }

  if (isGameFinal(game.status)) {
    const graded = gradeLegFromBox(leg, box);
    if (graded === "void") return { state: "void", actual, line, progress: null };
    return {
      state: graded === "hit" ? "won" : "lost",
      actual,
      line,
      progress: null,
    };
  }

  const progress =
    actual != null && line > 0 ? Math.min(0.99, actual / line) : 0;
  return { state: "live", actual, line, progress };
}