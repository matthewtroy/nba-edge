#!/usr/bin/env tsx
/**
 * Grade official card + priced projections; write per-slate and aggregate results.json.
 * Idempotent. Supabase settle sync uses NBA_EDGE_* when configured (no Supabase CLI).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  readFileFromDataBranch,
  restorePersistedDataFromBranch,
} from "../lib/restore-data-branch.js";
import { settleOfficialCard } from "../lib/settle-core.js";
import { buildResultsSlice } from "../lib/results-aggregate.js";
import type { OfficialCardFile } from "../lib/official-card-time.js";
import type { PickLeg } from "../lib/types.js";
import type { ResultsSlice } from "../lib/results-types.js";
import { buildResultsViewerFiles } from "../lib/results-viewer-bundle.js";
import { fetchScoreboard, fetchSummary } from "./fetch/espn.js";
import { formatYyyymmddInZone, parseBoxscore } from "./espn-parse.js";
import { gradePickCatalog } from "../lib/graded-leg.js";
import { BET_LABELS, settleOfficialBets } from "../lib/official-bet-settle.js";
import {
  extraGamesSgmRows,
  extraOfficialBetRows,
  gradeExtraBetLegs,
  loadExtraOfficialBets,
} from "../lib/extra-official-bets.js";
import { loadPreAppMainPlays, preAppMainPlayRows } from "../lib/pre-app-main-plays.js";
import { applyOfficialRecordWindow } from "../lib/results-record-window.js";
import { summarizeMainPlayExactLine } from "../lib/main-play-exact-line-profit.js";
import { settleGamesSgms, type GamesSgmBetRow } from "../lib/games-sgm-freeze.js";
import { valueLegRowsFromSingles } from "../lib/value-leg-track.js";
import { valueLegRowsFromExtraSingleLegBets } from "../lib/extra-single-value-legs.js";
import { valueSinglesForSlate, valueSinglesSourceLabel } from "../lib/value-singles-source.js";
import {
  picksTabLegRowsFromFreeze,
  slateNeedsPicksTabGrading,
} from "../lib/picks-tab-freeze.js";
import type { PicksTabLegRow } from "../lib/picks-tab-freeze.js";
import { loadPicksAtCommit } from "../lib/reasons-at-tip-restore.js";
import type { MetaJson } from "../lib/types.js";
import { slateResultsFrozen } from "../lib/settle-slate-freeze.js";
import {
  listRegradeSlateDates,
  listSettleSlateDates,
} from "../lib/settle-slate-list.js";
import { retentionMinYmd } from "../lib/slate-retention.js";
import { syncSettleToSupabase } from "./supabase-sync.js";
import { settleInjuryCombineForSlate } from "../lib/injury-combine-log.js";
import { loadClvStore } from "../lib/clv-store.js";
import { aggregateClosingLine } from "../lib/clv-aggregate.js";
import { appendNightlyEvidenceForSlate } from "../lib/evidence-nightly.js";
import { appendMinutesEvidenceForSlate } from "../lib/minutes-evidence.js";
import {
  appendAndRefitSettledLegCalibration,
  recordsFromSlateGrade,
} from "../lib/settled-legs-pipeline.js";
import { writeMarketPlattFile } from "./grading-run.js";
import { logGradingSanityChecks } from "../lib/grading-sanity-audit.js";
import { GRADER_VERSION, resultsGraderCurrent } from "../lib/grader-version.js";
import {
  reapplyCurrentGraderToSlice,
  slateNotBuiltFromCard,
} from "../lib/grader-reapply.js";
import type { SlateNotBuiltRow } from "../lib/results-types.js";

const ET = "America/New_York";

function dateFromYyyymmdd(s: string): Date {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6)) - 1;
  const d = Number(s.slice(6, 8));
  return new Date(Date.UTC(y, m, d, 17, 0, 0));
}

import type { BoxLine } from "./espn-parse.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public/data");
const fixtureMode = process.argv.includes("--fixture");
const regradeAll = process.argv.includes("--regrade");

async function loadFinalBoxes(
  now: Date,
  extraSlateDates: string[] = []
): Promise<Map<string, Map<string, BoxLine>>> {
  const cache = new Map<string, unknown>();
  const boxesByGame = new Map<string, Map<string, BoxLine>>();
  const etDays = new Set<string>();
  for (let i = 0; i <= 5; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    etDays.add(formatYyyymmddInZone(d, ET));
  }
  for (const slate of extraSlateDates) {
    etDays.add(slate.replace(/-/g, ""));
  }
  for (const et of etDays) {
    try {
      const board = await fetchScoreboard(dateFromYyyymmdd(et));
      const data = board as { events?: { id: string; status?: { type?: { name?: string } } }[] };
      for (const ev of data.events ?? []) {
        if (!(ev.status?.type?.name ?? "").toLowerCase().includes("final")) continue;
        const sum = cache.get(ev.id) ?? (await fetchSummary(ev.id));
        cache.set(ev.id, sum);
        boxesByGame.set(ev.id, parseBoxscore(sum, (sum as { plays?: unknown }).plays));
      }
    } catch {
      /* day */
    }
  }
  return boxesByGame;
}

function loadFixtureBoxes(): Map<string, Map<string, BoxLine>> {
  const p = path.join(rootDir, "fixtures/settle-boxes.json");
  const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Record<
    string,
    Record<string, BoxLine>
  >;
  const out = new Map<string, Map<string, BoxLine>>();
  for (const [gameId, players] of Object.entries(raw)) {
    out.set(gameId, new Map(Object.entries(players)));
  }
  return out;
}

function appendFrozenSlice(
  frozen: ResultsSlice,
  allOfficialLegs: ReturnType<typeof settleOfficialCard>["legs"],
  allOfficialBets: ReturnType<typeof settleOfficialBets>,
  allGraded: ReturnType<typeof gradePickCatalog>,
  allValue: ReturnType<typeof valueLegRowsFromSingles>,
  allGamesSgmBets: GamesSgmBetRow[],
  allPicksTab: PicksTabLegRow[],
  picksTabOverride?: PicksTabLegRow[]
): void {
  allGraded.push(...frozen.gradedLegs);
  allOfficialLegs.push(...frozen.official.legs);
  allOfficialBets.push(...frozen.official.bets);
  allValue.push(...frozen.valueLegs.legs);
  if (frozen.gamesSgm?.bets?.length) {
    allGamesSgmBets.push(...frozen.gamesSgm.bets);
  }
  if (picksTabOverride?.length) {
    allPicksTab.push(...picksTabOverride);
  } else if (frozen.picksTab?.legs?.length) {
    allPicksTab.push(...frozen.picksTab.legs);
  }
}

function loadPicks(slateDate: string): PickLeg[] {
  const p = path.join(outDir, slateDate, "picks.json");
  if (fs.existsSync(p)) {
    return JSON.parse(fs.readFileSync(p, "utf8")) as PickLeg[];
  }
  if (regradeAll) {
    const raw = readFileFromDataBranch(rootDir, `public/data/${slateDate}/picks.json`);
    if (raw) return JSON.parse(raw) as PickLeg[];
  }
  return [];
}

function loadOfficialCard(slateDate: string): OfficialCardFile | null {
  const cardPath = path.join(outDir, slateDate, "official-card.json");
  if (!fs.existsSync(cardPath)) return null;
  return JSON.parse(fs.readFileSync(cardPath, "utf8")) as OfficialCardFile;
}

function loadMeta(slateDate: string): MetaJson | null {
  const p = path.join(outDir, slateDate, "meta.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as MetaJson;
}

function sliceUnchanged(a: ResultsSlice | null, b: ResultsSlice): boolean {
  if (!a) return false;
  return (
    JSON.stringify(a.official.legs) === JSON.stringify(b.official.legs) &&
    JSON.stringify(a.official.bets) === JSON.stringify(b.official.bets) &&
    JSON.stringify(a.gradedLegs) === JSON.stringify(b.gradedLegs) &&
    JSON.stringify(a.valueLegs.legs) === JSON.stringify(b.valueLegs.legs) &&
    JSON.stringify(a.gamesSgm ?? null) === JSON.stringify(b.gamesSgm ?? null) &&
    JSON.stringify(a.picksTab ?? null) === JSON.stringify(b.picksTab ?? null)
  );
}

function loadPrevSlateSlice(slateDate: string): ResultsSlice | null {
  const slatePath = path.join(outDir, slateDate, "results.json");
  if (!fs.existsSync(slatePath)) return null;
  return JSON.parse(fs.readFileSync(slatePath, "utf8")) as ResultsSlice;
}

async function main() {
  if (process.env.SETTLE_DATA_RESTORED !== "1") restorePersistedDataFromBranch(rootDir);
  const now = new Date();
  const minRetention = retentionMinYmd(now);
  const slateDates = listSettleSlateDates(rootDir, outDir, now);

  const frozenByDate = new Map<string, ResultsSlice>();
  for (const slateDate of slateDates) {
    const prev = loadPrevSlateSlice(slateDate);
    if (
      !regradeAll &&
      prev &&
      slateResultsFrozen(prev) &&
      resultsGraderCurrent(prev)
    ) {
      frozenByDate.set(slateDate, prev);
    }
  }

  const allNotBuiltBySlate: SlateNotBuiltRow[] = [];

  const regradeDates = regradeAll
    ? slateDates
    : listRegradeSlateDates(slateDates, now, (d) => frozenByDate.has(d));

  const boxes = fixtureMode
    ? loadFixtureBoxes()
    : await loadFinalBoxes(now, regradeDates);

  const allOfficialLegs: ReturnType<typeof settleOfficialCard>["legs"] = [];
  const allOfficialBets: ReturnType<typeof settleOfficialBets> = [];
  const allGraded: ReturnType<typeof gradePickCatalog> = [];
  const allValue: ReturnType<typeof valueLegRowsFromSingles> = [];
  const allGamesSgmBets: GamesSgmBetRow[] = [];
  const allPicksTab: PicksTabLegRow[] = [];
  const settledLegBatch: ReturnType<typeof recordsFromSlateGrade> = [];

  const extraBets = loadExtraOfficialBets(rootDir);
  for (const slateDate of slateDates) {
    const prevSlate = loadPrevSlateSlice(slateDate);
    const frozen = frozenByDate.get(slateDate) ?? null;
    const inRetention = slateDate >= minRetention;
    const cardForNotBuilt = loadOfficialCard(slateDate);
    if (cardForNotBuilt) allNotBuiltBySlate.push(slateNotBuiltFromCard(cardForNotBuilt));

    // Outdated graderVersion: rebuild from frozen slice without ESPN (Q1 void etc.).
    if (
      !regradeAll &&
      !frozen &&
      prevSlate &&
      slateResultsFrozen(prevSlate) &&
      !resultsGraderCurrent(prevSlate)
    ) {
      const card = cardForNotBuilt;
      const upgraded = reapplyCurrentGraderToSlice(prevSlate, card, now);
      const slateDir = path.join(outDir, slateDate);
      const slatePath = path.join(slateDir, "results.json");
      if (!sliceUnchanged(prevSlate, upgraded)) {
        fs.mkdirSync(slateDir, { recursive: true });
        fs.writeFileSync(slatePath, JSON.stringify(upgraded, null, 2));
      }
      console.log(
        `settle: grader ${GRADER_VERSION} reapply ${slateDate} · ` +
          `graded ${upgraded.gradedLegs.length} · picksTab ${upgraded.picksTab?.legs.length ?? 0}`
      );
      appendFrozenSlice(
        upgraded,
        allOfficialLegs,
        allOfficialBets,
        allGraded,
        allValue,
        allGamesSgmBets,
        allPicksTab
      );
      continue;
    }

    if (!inRetention && !regradeAll) {
      if (frozen) {
        appendFrozenSlice(
          frozen,
          allOfficialLegs,
          allOfficialBets,
          allGraded,
          allValue,
          allGamesSgmBets,
          allPicksTab
        );
      } else {
        console.warn(`settle: skip ${slateDate} — outside retention, no frozen results.json`);
      }
      continue;
    }

    if (frozen && !regradeAll) {
      const card = cardForNotBuilt;
      if (slateNeedsPicksTabGrading(card, prevSlate)) {
        const picksTabRows = picksTabLegRowsFromFreeze(
          slateDate,
          card!.picksTabLegs!,
          frozen.gradedLegs
        );
        const slateSlice = buildResultsSlice({
          officialLegs: frozen.official.legs,
          officialBets: frozen.official.bets,
          valueLegRows: frozen.valueLegs.legs,
          gradedLegs: frozen.gradedLegs,
          gamesSgmBets: frozen.gamesSgm?.bets,
          picksTabLegRows: picksTabRows,
          now,
          graderVersion: GRADER_VERSION,
          notBuiltBySlate: card ? [slateNotBuiltFromCard(card)] : undefined,
        });
        const slateDir = path.join(outDir, slateDate);
        const slatePath = path.join(slateDir, "results.json");
        if (!sliceUnchanged(prevSlate, slateSlice)) {
          fs.mkdirSync(slateDir, { recursive: true });
          fs.writeFileSync(slatePath, JSON.stringify(slateSlice, null, 2));
        }
        console.log(
          `settle: picks tab backfill ${slateDate} · ${card!.picksTabLegs!.length} frozen · ${picksTabRows.length} settled`
        );
        appendFrozenSlice(
          frozen,
          allOfficialLegs,
          allOfficialBets,
          allGraded,
          allValue,
          allGamesSgmBets,
          allPicksTab,
          picksTabRows
        );
      } else {
        appendFrozenSlice(
          frozen,
          allOfficialLegs,
          allOfficialBets,
          allGraded,
          allValue,
          allGamesSgmBets,
          allPicksTab
        );
      }
      continue;
    }

    const picks = loadPicks(slateDate);
    const useFrozenGrade = Boolean(frozen) && !regradeAll;
    const graded = useFrozenGrade
      ? frozen!.gradedLegs
      : gradePickCatalog(picks, slateDate, boxes);
    if (!useFrozenGrade && boxes.size) {
      settleInjuryCombineForSlate(rootDir, slateDate, boxes);
    }
    if (!useFrozenGrade && graded.length) {
      settledLegBatch.push(...recordsFromSlateGrade(slateDate, picks, graded));
    }
    allGraded.push(...graded);

    const card = cardForNotBuilt;
    let officialLegs: ReturnType<typeof settleOfficialCard>["legs"] = [];
    let officialBets: ReturnType<typeof settleOfficialBets> = [];
    let gamesSgmBets: GamesSgmBetRow[] = [];
    if (card) {
      officialLegs = useFrozenGrade
        ? frozen!.official.legs
        : settleOfficialCard(card, boxes).legs;
      const slateExtras = extraBets.slates?.[slateDate];
      const extraLegIds = [
        ...(slateExtras?.extraBets ?? []).flatMap((b) => b.legIds),
        ...(slateExtras?.extraGamesSgms ?? []).flatMap((b) => b.legIds),
      ];
      const resolveErrors: string[] = [];
      const extraLegResults = gradeExtraBetLegs(extraLegIds, picks, boxes, resolveErrors);
      for (const msg of resolveErrors) {
        console.error(`\x1b[31msettle: ${msg}\x1b[0m`);
      }
      const legResults = new Map([
        ...graded.map((g) => [g.id, g.result] as const),
        ...officialLegs.map((l) => [l.id, l.result] as const),
        ...extraLegResults,
      ]);
      const publishedBets = settleOfficialBets(card, officialLegs);
      officialBets = [
        ...publishedBets,
        ...extraOfficialBetRows(slateDate, legResults, extraBets, publishedBets),
      ];
      gamesSgmBets = [
        ...settleGamesSgms(slateDate, card.gamesSgms, legResults),
        ...extraGamesSgmRows(slateDate, legResults, extraBets),
      ];
      allOfficialLegs.push(...officialLegs);
      allOfficialBets.push(...officialBets);
      allGamesSgmBets.push(...gamesSgmBets);
    } else if (frozen) {
      officialLegs = frozen.official.legs;
      officialBets = frozen.official.bets;
      allOfficialLegs.push(...officialLegs);
      allOfficialBets.push(...officialBets);
    }

    const { singles, source } = valueSinglesForSlate({
      card,
      meta: loadMeta(slateDate),
      currentPicks: picks,
      loadPicksAtCommit: (commit) => loadPicksAtCommit(rootDir, slateDate, commit),
    });
    const gradedMap = new Map(graded.map((g) => [g.id, g]));
    const legResultsMap = new Map<string, import("../lib/settle-core.js").CardLegResult>([
      ...graded.map((g) => [g.id, g.result] as const),
      ...officialLegs.map((l) => [l.id, l.result] as const),
    ]);
    const valueRows = [
      ...valueLegRowsFromSingles(slateDate, singles, graded),
      ...valueLegRowsFromExtraSingleLegBets(officialBets, gradedMap, legResultsMap, picks),
    ];
    console.log(
      `settle: singles ${slateDate} · ${singles.length} frozen (${valueSinglesSourceLabel(source)}) · ${valueRows.length} settled`
    );
    allValue.push(...valueRows);

    const picksTabRows = card?.picksTabLegs?.length
      ? picksTabLegRowsFromFreeze(slateDate, card.picksTabLegs, graded)
      : [];
    allPicksTab.push(...picksTabRows);
    if (card?.picksTabLegs?.length) {
      console.log(
        `settle: picks tab ${slateDate} · ${card.picksTabLegs.length} frozen · ${picksTabRows.length} settled`
      );
    }

    if (
      regradeAll &&
      prevSlate?.gradedLegs?.length &&
      !graded.length &&
      picks.length > 0
    ) {
      console.warn(
        `settle: regrade ${slateDate} — no graded legs (missing boxes?); keeping prior slice`
      );
      appendFrozenSlice(
        prevSlate,
        allOfficialLegs,
        allOfficialBets,
        allGraded,
        allValue,
        allGamesSgmBets,
        allPicksTab,
        prevSlate.picksTab?.legs
      );
      continue;
    }

    const slateSlice = buildResultsSlice({
      officialLegs,
      officialBets,
      valueLegRows: valueRows,
      gradedLegs: graded,
      gamesSgmBets,
      picksTabLegRows: picksTabRows,
      now,
      graderVersion: GRADER_VERSION,
      notBuiltBySlate: card ? [slateNotBuiltFromCard(card)] : undefined,
    });

    const slateDir = path.join(outDir, slateDate);
    const slatePath = path.join(slateDir, "results.json");
    if (!sliceUnchanged(prevSlate, slateSlice)) {
      fs.mkdirSync(slateDir, { recursive: true });
      fs.writeFileSync(slatePath, JSON.stringify(slateSlice, null, 2));
    }
    if ((!frozen || regradeAll) && graded.some((g) => g.result !== "pending")) {
      try {
        const ev = appendNightlyEvidenceForSlate(rootDir, slateDate);
        if (ev) {
          console.log(
            `evidence: ${slateDate} · ${ev.legCount} legs · pit ${ev.pitOk ? "ok" : "violations"}`
          );
        }
        const minsEv = appendMinutesEvidenceForSlate(rootDir, slateDate, boxes.size ? new Set([...boxes.keys()]) : undefined);
        if (minsEv) {
          console.log(
            `minutes evidence: ${slateDate} · MAE ${minsEv.maeOverall.toFixed(2)} · ${minsEv.withActual} actuals`
          );
        }
      } catch (e) {
        console.warn("evidence:", e instanceof Error ? e.message : e);
      }
    }
  }

  const cardDates = new Set(slateDates.filter((d) => loadOfficialCard(d) != null));
  const preAppBets = preAppMainPlayRows(loadPreAppMainPlays(rootDir), cardDates);

  const cardByDate = new Map<string, OfficialCardFile | null>();
  const picksByDate = new Map<string, PickLeg[]>();
  for (const slateDate of slateDates) {
    cardByDate.set(slateDate, loadOfficialCard(slateDate));
    picksByDate.set(slateDate, loadPicks(slateDate));
  }

  const windowed = applyOfficialRecordWindow({
    officialLegs: allOfficialLegs,
    officialBets: [...preAppBets, ...allOfficialBets],
    valueLegRows: allValue,
    gradedLegs: allGraded,
    gamesSgmBets: allGamesSgmBets,
    picksTabLegRows: allPicksTab,
  });

  const clvStore = loadClvStore(outDir);
  const legsById = new Map(
    windowed.officialLegs.map((row) => [
      row.id,
      {
        id: row.id,
        gameId: "",
        team: "",
        opponent: "",
        playerId: "",
        playerName: row.playerName,
        headshotUrl: "",
        market: row.market as PickLeg["market"],
        line: row.line,
        probability: row.probability,
        fairPrice: row.bestPrice ?? 2,
        takeAt: 1.01,
        tags: row.tags ?? [],
      } satisfies PickLeg,
    ])
  );
  const closingLine = aggregateClosingLine(
    clvStore.legs,
    legsById,
    windowed.officialBets
  );

  const mainPlayRecord = summarizeMainPlayExactLine(
    windowed.officialBets,
    (ymd) => cardByDate.get(ymd) ?? null,
    (ymd) => picksByDate.get(ymd) ?? []
  );

  allNotBuiltBySlate.sort((a, b) => b.slateDate.localeCompare(a.slateDate));

  const aggregate = buildResultsSlice({
    officialLegs: windowed.officialLegs,
    officialBets: windowed.officialBets,
    valueLegRows: windowed.valueLegRows,
    gradedLegs: windowed.gradedLegs,
    gamesSgmBets: windowed.gamesSgmBets,
    picksTabLegRows: windowed.picksTabLegRows,
    clvStore,
    closingLine,
    mainPlayRecord,
    now,
    graderVersion: GRADER_VERSION,
    notBuiltBySlate: allNotBuiltBySlate,
  });

  const resultsPath = path.join(outDir, "results.json");
  let previous: ResultsSlice | null = null;
  if (fs.existsSync(resultsPath)) {
    previous = JSON.parse(fs.readFileSync(resultsPath, "utf8")) as ResultsSlice;
  }

  logGradingSanityChecks(windowed.gradedLegs);

  const unchanged = sliceUnchanged(previous, aggregate);
  if (!unchanged) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(resultsPath, JSON.stringify(aggregate, null, 2));
    const viewer = buildResultsViewerFiles(aggregate);
    fs.writeFileSync(path.join(outDir, "results-summary.json"), JSON.stringify(viewer.summary));
    fs.writeFileSync(path.join(outDir, "results-details.json"), JSON.stringify(viewer.details));
    const { record } = aggregate.official;
    console.log(
      `settle: bets ${record.bets} · W-${record.won} L-${record.lost} V-${record.void} · ` +
        `staked ${record.staked}u profit ${record.profit.toFixed(2)}u`
    );
  } else {
    console.log("settle: idempotent — no changes");
  }
  const mainPlay = aggregate.official.byBetType[BET_LABELS.mainPlay];
  if (mainPlay) {
    console.log(
      `settle: Main Play ${mainPlay.won}-${mainPlay.lost} · staked ${mainPlay.staked}u · ` +
        `profit ${mainPlay.profit >= 0 ? "+" : ""}${mainPlay.profit.toFixed(2)}u`
    );
  }

  if (aggregate.model.h2hCalibration?.length) {
    const { formatH2hCalibrationTable } = await import("../lib/h2h-calibration.js");
    console.log("settle: H2H calibration vs model p\n" + formatH2hCalibrationTable(aggregate.model.h2hCalibration));
  }

  try {
    if (settledLegBatch.length) {
      const cal = appendAndRefitSettledLegCalibration(rootDir, settledLegBatch);
      console.log(
        `settle: settled-legs +${cal.appended} · pool ${cal.legCount} · calibration refit`
      );
    }
    const histPath = path.join(outDir, "history.json");
    if (fs.existsSync(histPath)) {
      const history = JSON.parse(fs.readFileSync(histPath, "utf8")) as { legs: unknown[] };
      writeMarketPlattFile(outDir, history.legs as import("../lib/types.js").HistoryLeg[]);
    }
  } catch (e) {
    console.warn("settle: settled-leg calibration skipped", e);
  }

  try {
    const { loadScorecardBets } = await import("../lib/bet-scorecard-load.js");
    const { buildBetScorecard } = await import("../lib/bet-scorecard.js");
    const scorecard = buildBetScorecard(loadScorecardBets(outDir), now);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "bet-scorecard.json"),
      `${JSON.stringify(scorecard, null, 2)}\n`
    );
    console.log(
      `settle: bet scorecard ${scorecard.bets} bets (${scorecard.draftBets} draft)`
    );
  } catch (e) {
    console.warn("settle: bet scorecard skipped", e);
  }

  await syncSettleToSupabase(rootDir, {
    slates: slateDates.map((slateDate) => ({
      slateDate,
      graded: allGraded
        .filter((g) => g.slateDate === slateDate)
        .map((g) => ({
          id: g.id,
          slateDate: g.slateDate,
          playerId: g.playerId,
          gameId: g.gameId,
          market: g.market,
          line: g.line,
          result: g.result,
          actualValue: g.actualValue,
          probability: g.probability,
          probabilityMatchupShadow: g.probabilityMatchupShadow,
          bestPrice: g.bestPrice,
          bestBookie: g.bestBookie,
          fairPrice: g.fairPrice,
        })),
      officialBets: allOfficialBets
        .filter((b) => b.slateDate === slateDate)
        .map((b) => ({
          slateDate: b.slateDate,
          betType: b.betType,
          label: b.label,
          variant: b.variant,
          result: b.result,
          profitUnits: b.profitUnits,
          stakeUnits: b.stakeUnits,
        })),
      officialLegs: allOfficialLegs.filter((l) => l.slateDate === slateDate),
    })),
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});