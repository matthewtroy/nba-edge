import type { DataIndexFile } from "./data-index.js";
import type { ScoutMetaFile } from "./scout-budget-ui.js";
import type { SweepMetaFile } from "./sweep-meta.js";
import { SCOUT_MONTHLY_CAP_CREDITS } from "./scout-budget-ui.js";
import { scoutBudgetAdminLine, scoutPipelineStatusLine } from "./scout-admin-banner.js";
import type { SlateGame } from "./types.js";

export type AdminPipelinePanelInput = {
  selectedDate: string;
  index?: DataIndexFile | null;
  scoutMeta?: ScoutMetaFile | null;
  sweepMeta?: SweepMetaFile | null;
  oddsCacheCreditsRemaining?: number;
  oddsCacheCreditsUsed?: number;
  officialPublishedAt?: string | null;
  pipelineRuns?: { at: string; status: string }[];
  now?: Date;
  dataRoot?: string;
  priorSlate?: SlateGame[];
};

export function adminPipelinePanelLines(input: AdminPipelinePanelInput): string[] {
  const now = input.now ?? new Date();
  const lines: string[] = [];
  lines.push("Odds provider: The Odds API (v4)");
  const used = input.scoutMeta?.creditsUsed ?? input.oddsCacheCreditsUsed;
  if (used != null || input.oddsCacheCreditsRemaining != null) {
    const rem = input.oddsCacheCreditsRemaining;
    const month = input.scoutMeta?.month ?? "—";
    lines.push(
      `API credits · remaining ${rem ?? "—"} · used this month ${used ?? "—"} (${month})`
    );
  }

  const targetSlate = input.index?.nextSlateDate;
  const priorSlate = input.priorSlate ?? [];
  if (targetSlate && input.scoutMeta && priorSlate.length) {
    const statusLine = scoutPipelineStatusLine({
      targetSlateDate: targetSlate,
      meta: input.scoutMeta,
      priorSlate,
      now,
    });
    if (statusLine) lines.push(statusLine);
  }

  const scoutLine = scoutBudgetAdminLine(
    input.scoutMeta ?? undefined,
    input.oddsCacheCreditsRemaining
  );
  if (scoutLine) lines.push(scoutLine);
  lines.push(`Scout cap: ${SCOUT_MONTHLY_CAP_CREDITS.toLocaleString()} credits / calendar month`);
  if (input.scoutMeta?.lastPullAt) {
    lines.push(`Last scout pull: ${input.scoutMeta.lastPullAt}`);
  }
  if (input.index?.nextSlateDate) {
    lines.push(`Next slate tab: ${input.index.nextSlateDate}`);
  }
  if (input.officialPublishedAt) {
    lines.push(`Last publish: ${input.officialPublishedAt}`);
  } else {
    lines.push(`Last publish: not on record for ${input.selectedDate}`);
  }
  if (input.sweepMeta?.lastSweepAt) {
    lines.push(`lastSweepAt: ${input.sweepMeta.lastSweepAt}`);
  } else {
    lines.push("lastSweepAt: —");
  }
  lines.push("Timer source: Supabase schedule (GitHub dispatch fallback)");
  const runs = input.pipelineRuns ?? [];
  if (runs.length) {
    lines.push("Last pipeline runs:");
    for (const r of runs.slice(0, 5)) {
      lines.push(`  · ${r.at} — ${r.status}`);
    }
  } else {
    lines.push("Last pipeline runs: (not synced to static bundle)");
  }
  return lines;
}