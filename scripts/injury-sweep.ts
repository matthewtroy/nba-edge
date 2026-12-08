import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  fetchScoreboard,
  fetchLeagueInjuries,
  fetchRoster,
} from "./fetch/espn.js";
import { fetchLatestInjuryPdf, parsePdfInjuries } from "./fetch/nba-pdf.js";
import {
  mergeOfficialPdfIntoInjuries,
  officialReportUnappliedAdminLine,
  shouldWarnOfficialReportUnapplied,
  slateUsEtGameDates,
  type OfficialPdfRow,
} from "../lib/official-injury-report.js";
import {
  clearInjuriesAbsentFromOfficialReport,
  officialNormalizedNamesFromRows,
} from "../lib/official-report-absences.js";
import {
  createB2bScoreboardParser,
  formatYyyymmddInZone,
  parseEspnLeagueInjuries,
} from "./espn-parse.js";
import { normalizePlayerName } from "../lib/player-names.js";
import type { InjuryEntry, SlateGame } from "../lib/types.js";
import { slateTipDateFromGames, slateTeamIds } from "../lib/slate-today.js";
import { slateDataDir } from "../lib/data-index.js";
import { restorePersistedDataFromBranch } from "../lib/restore-data-branch.js";
import {
  INJURY_STATUS_HISTORY_FILE,
  refreshInjuryStatusHistoryFile,
} from "../lib/injury-status-history.js";
import {
  backfillCurrentInjuryStatusFields,
  prepareInjuriesForPersist,
} from "../lib/injury-status-persist.js";
import { writeInjuryStatusHistoryFile } from "../lib/injury-status-history.js";
import { mergeInjuriesReportTime } from "../lib/injury-tip-freeze.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { dedupeInjurySlateRows } from "../lib/injury-slate-merge.js";
import {
  readRostersFile,
  rosterIndexFromFile,
  type RosterPlayer,
} from "../lib/rosters-file.js";
import {
  abortSweepLock,
  finishSweepRun,
  tryAcquireSweepLock,
  type SweepMetaSource,
} from "../lib/sweep-meta.js";
import { loadSlateGamesFromData } from "../lib/clv-pretip-slate.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import {
  expectedNextSlateFolderYmd,
  nextSlateRolloverAlertLines,
} from "../lib/next-slate-rollover-alerts.js";
import { resolveScoutPriorSlateGames } from "../lib/scout-slate.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public/data");
const ET = "America/New_York";
const HORIZON_MS = 48 * 60 * 60 * 1000;

function dateFromYyyymmdd(s: string): Date {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6)) - 1;
  const d = Number(s.slice(6, 8));
  return new Date(Date.UTC(y, m, d, 12, 0, 0));
}

function dedupeGames(games: SlateGame[]): SlateGame[] {
  const m = new Map<string, SlateGame>();
  for (const g of games) m.set(g.id, g);
  return [...m.values()];
}

function gamesWithinHorizon(games: SlateGame[], now: Date): SlateGame[] {
  const max = now.getTime() + HORIZON_MS;
  return games.filter((g) => {
    const t = Date.parse(g.startTime);
    return Number.isFinite(t) && t <= max && t >= now.getTime() - 3 * 60 * 60 * 1000;
  });
}

function injuryJsonFingerprint(root: string, dates: string[]): string {
  const parts: string[] = [];
  for (const d of dates) {
    const p = path.join(root, d, "injuries.json");
    if (fs.existsSync(p)) parts.push(fs.readFileSync(p, "utf8"));
  }
  const hist = path.join(root, INJURY_STATUS_HISTORY_FILE);
  if (fs.existsSync(hist)) parts.push(fs.readFileSync(hist, "utf8"));
  return parts.join("\n");
}

async function fetchSlateGames(now: Date): Promise<SlateGame[]> {
  const b2b = createB2bScoreboardParser();
  const etToday = formatYyyymmddInZone(now, ET);
  let merged: SlateGame[] = [];
  try {
    const board = await fetchScoreboard(dateFromYyyymmdd(etToday));
    merged = await b2b.parseScoreboardForEtDay(etToday, board);
  } catch {
    return [];
  }
  const tomorrow = new Date(now.getTime() + 86400000);
  const etTomorrow = formatYyyymmddInZone(tomorrow, ET);
  if (etTomorrow !== etToday) {
    try {
      const board = await fetchScoreboard(dateFromYyyymmdd(etTomorrow));
      const parsed = await b2b.parseScoreboardForEtDay(etTomorrow, board);
      merged = dedupeGames([...merged, ...parsed]);
    } catch {
      /* optional tomorrow board */
    }
  }
  return gamesWithinHorizon(merged, now);
}

function playerLookupFromRosters(
  players: RosterPlayer[],
  teamIds: string[]
): Map<string, { teamId: string; teamName: string; playerId: string }> {
  const allowed = new Set(teamIds);
  const m = new Map<string, { teamId: string; teamName: string; playerId: string }>();
  for (const p of players) {
    if (!allowed.has(p.teamId)) continue;
    m.set(normalizePlayerName(p.name), {
      teamId: p.teamId,
      teamName: p.teamName,
      playerId: p.playerId,
    });
  }
  return m;
}

async function fetchInjuriesForSlate(
  slate: SlateGame[],
  now: Date,
  opts?: { rostersFromFile?: boolean; dataRoot?: string }
): Promise<InjuryEntry[]> {
  const slateByTeam = new Map<string, string>();
  for (const g of slate) {
    slateByTeam.set(g.homeTeamId, g.id);
    slateByTeam.set(g.awayTeamId, g.id);
  }
  const teamIds = [...new Set(slate.flatMap((g) => [g.homeTeamId, g.awayTeamId]))];
  const playerTeamLookup = new Map<
    string,
    { teamId: string; teamName: string; playerId: string }
  >();

  const rosterFile =
    opts?.rostersFromFile && opts.dataRoot
      ? readRostersFile(opts.dataRoot)
      : null;
  if (rosterFile?.players?.length) {
    const fromFile = playerLookupFromRosters(rosterFile.players, teamIds);
    for (const [k, v] of fromFile) playerTeamLookup.set(k, v);
  }
  if (!playerTeamLookup.size) {
    for (const tid of teamIds) {
      try {
        const raw = await fetchRoster(tid);
        const data = raw as {
          team?: { displayName?: string };
          athletes?: { id: string; displayName?: string; fullName?: string }[];
        };
        const teamName = data.team?.displayName ?? "";
        for (const a of data.athletes ?? []) {
          const name = a.displayName ?? a.fullName ?? "";
          playerTeamLookup.set(normalizePlayerName(name), {
            teamId: tid,
            teamName,
            playerId: a.id,
          });
        }
      } catch {
        /* roster optional */
      }
    }
  }

  let injuries: InjuryEntry[] = [];
  try {
    const rawInj = await fetchLeagueInjuries();
    injuries = parseEspnLeagueInjuries(rawInj, slateByTeam);
  } catch {
    /* ESPN stale */
  }
  injuries = injuries.filter((i) => teamIds.includes(i.teamId));

  let officialParsedOk = false;
  let officialNames = new Set<string>();
  let officialReportTime = now.toISOString();

  try {
    const pdfOutcome = await fetchLatestInjuryPdf(now, {
      slateEtYmds: slateUsEtGameDates(slate),
    });
    if (pdfOutcome.ok) {
      const pdf = pdfOutcome.result;
      const officialRows: OfficialPdfRow[] = parsePdfInjuries(pdf.text);
      officialNames = officialNormalizedNamesFromRows(officialRows);
      const merged = mergeOfficialPdfIntoInjuries({
        injuries,
        officialRows,
        slate,
        slateByTeam,
        playerTeamLookup,
        pdfUrl: pdf.url,
        fallbackReportTime: now.toISOString(),
      });
      injuries = merged.injuries;
      officialParsedOk = merged.officialReport.rowsParsed > 0;
      officialReportTime = merged.officialReport.reportTime;
      if (shouldWarnOfficialReportUnapplied(slate, merged.officialReport, now)) {
        console.warn(`injury-sweep: ${officialReportUnappliedAdminLine(merged.officialReport)}`);
      }
    }
  } catch {
    /* NBA PDF optional */
  }

  injuries = clearInjuriesAbsentFromOfficialReport({
    injuries,
    officialNormalizedNames: officialNames,
    slate,
    reportTime: officialReportTime,
    officialParsedOk,
  });
  return injuries;
}

function teamPlayerIdsFromCache(
  slate: SlateGame[],
  cache: ReturnType<typeof loadGameLogCache>
): Map<string, string[]> {
  const teams = slateTeamIds(slate);
  const byTeam = new Map<string, string[]>();
  for (const id of Object.keys(cache)) {
    const logs = cache[id]?.logs;
    const teamId = logs?.find((g) => g.teamId)?.teamId;
    if (!teamId || !teams.has(teamId)) continue;
    const arr = byTeam.get(teamId) ?? [];
    if (!arr.includes(id)) arr.push(id);
    byTeam.set(teamId, arr);
  }
  return byTeam;
}

function sweepSourceFromEnv(): SweepMetaSource {
  return process.env.INJURY_SWEEP_SOURCE === "pipeline" ? "pipeline" : "injury-sweep";
}

function logNextSlateRolloverAlerts(
  slate: SlateGame[],
  now: Date
): void {
  const index = loadDataIndexFile(outDir);
  const priorSlate = resolveScoutPriorSlateGames(outDir, slate, now);
  const expectedNext =
    slate.length > 0 ? expectedNextSlateFolderYmd(slate, now) : null;
  for (const line of nextSlateRolloverAlertLines({
    now,
    dataRoot: outDir,
    index,
    priorSlate,
    expectedNextFolder: expectedNext,
  })) {
    console.error(line);
  }
}

export type RunInjurySweepOpts = {
  skipClv?: boolean;
  skipNewsOdds?: boolean;
  skipNotify?: boolean;
  rostersFromFile?: boolean;
  fastInjuryNotify?: boolean;
  source?: SweepMetaSource;
  /** Exit 0 without work when outside fast injury window */
  requireFastWindow?: boolean;
};

/** Injury refresh, void notify, CLV early/final, lastSweepAt — shared by workflow + pipeline piggyback. */
export async function runInjurySweep(opts: RunInjurySweepOpts = {}): Promise<void> {
  const source = opts.source ?? sweepSourceFromEnv();
  const now = new Date();
  restorePersistedDataFromBranch(rootDir, { requireWhenDataBranch: true });
  refreshInjuryStatusHistoryFile(rootDir, now);

  if (opts.requireFastWindow) {
    const { fastInjuryWindowOpen } = await import("../lib/fast-injury-window.js");
    const win = fastInjuryWindowOpen(outDir, now);
    if (!win.open) {
      console.log(`fast-injury-lane: skipped — ${win.reason}`);
      return;
    }
  }

  const runClvPretip = async (slate: SlateGame[]) => {
    if (opts.skipClv) return;
    try {
      const { runClvInjurySweepStep } = await import("./clv-injury-sweep-step.js");
      await runClvInjurySweepStep(rootDir, slate, now);
    } catch (e) {
      const detail = e instanceof Error ? e.stack ?? e.message : String(e);
      console.error("injury-sweep: clv pretip failed", e);
      const line = detail.split("\n")[0]?.slice(0, 800) ?? "unknown";
      console.log(`::warning:: injury-sweep clv pretip failed: ${line}`);
    }
  };

  const lock = tryAcquireSweepLock(outDir, source, now);
  if (!lock.acquired) {
    console.log(`injury-sweep: concurrent sweep skipped — ${lock.reason}`);
    const slate = loadSlateGamesFromData(outDir, now);
    if (slate.length) await runClvPretip(slate);
    return;
  }

  try {
    let slate = await fetchSlateGames(now);
    if (!slate.length) {
      const fromData = loadSlateGamesFromData(outDir, now);
      if (fromData.length) {
        console.log(
          `injury-sweep: scoreboard empty — using ${fromData.length} games from restored slate.json`
        );
        slate = fromData;
      }
    }
    if (!slate.length) {
      finishSweepRun(outDir, source, now);
      console.log("injury-sweep: no games in 48h window — exit");
      await runClvPretip(loadSlateGamesFromData(outDir, now));
      logNextSlateRolloverAlerts(slate, now);
      return;
    }

  const injuriesAll = await fetchInjuriesForSlate(slate, now, {
    rostersFromFile: opts.rostersFromFile === true,
    dataRoot: outDir,
  });
  const byTip = new Map<string, SlateGame[]>();
  for (const g of slate) {
    const tip = slateTipDateFromGames([g]);
    if (!tip) continue;
    const arr = byTip.get(tip) ?? [];
    arr.push(g);
    byTip.set(tip, arr);
  }

  const dates = [...byTip.keys()];
  const fpBefore = injuryJsonFingerprint(outDir, dates);
  const gameCache = loadGameLogCache(outDir);

  for (const [tipDate, games] of byTip) {
    const outSlateDir = slateDataDir(outDir, tipDate);
    if (!fs.existsSync(path.join(outSlateDir, "slate.json"))) {
      fs.mkdirSync(outSlateDir, { recursive: true });
      fs.writeFileSync(path.join(outSlateDir, "slate.json"), JSON.stringify(games, null, 2));
    }
    const teams = slateTeamIds(games);
    const rosterIndex = rosterIndexFromFile(readRostersFile(outDir));
    const merged = dedupeInjurySlateRows(
      mergeInjuriesReportTime(injuriesAll.filter((i) => teams.has(i.teamId))),
      rosterIndex
    );
    const priorPath = path.join(outSlateDir, "injuries.json");
    const hadPrevious = fs.existsSync(priorPath);
    const prior = hadPrevious
      ? (JSON.parse(fs.readFileSync(priorPath, "utf8")) as InjuryEntry[])
      : [];
    const teamPlayerIds = teamPlayerIdsFromCache(games, gameCache);
    const { injuries, history } = prepareInjuriesForPersist(
      outDir,
      tipDate,
      prior,
      merged,
      teamPlayerIds,
      now.toISOString()
    );
    const histPath = path.join(outDir, INJURY_STATUS_HISTORY_FILE);
    writeInjuryStatusHistoryFile(histPath, history);
    fs.writeFileSync(priorPath, `${JSON.stringify(injuries, null, 2)}\n`);
    console.log(`injury-sweep: ${tipDate} · ${injuries.length} injuries`);
    try {
      const { diffNewsEvents, mergeNewsEvents } = await import("../lib/news-events.js");
      const {
        executeNewsOddsPull,
        newsBudgetForDay,
        newsOddsLiveEnabled,
        NEWS_ODDS_MARKETS,
      } = await import("../lib/news-odds-budget.js");
      const logsByPlayer = new Map(
        Object.entries(gameCache).map(([id, row]) => [id, row.logs ?? []])
      );
      const teamIdByPlayer = new Map(
        Object.entries(gameCache)
          .filter(([, row]) => row.teamId)
          .map(([id, row]) => [id, row.teamId as string])
      );
      const fresh = diffNewsEvents({
        previous: prior,
        next: injuries,
        hadPrevious,
        at: now.toISOString(),
        logsByPlayer,
        teamIdByPlayer,
      });
      const eventsPath = path.join(outSlateDir, "news-events.json");
      const existing = fs.existsSync(eventsPath)
        ? (JSON.parse(fs.readFileSync(eventsPath, "utf8")) as import("../lib/news-events.js").NewsEvent[])
        : [];
      fs.writeFileSync(
        eventsPath,
        `${JSON.stringify(mergeNewsEvents(existing, fresh), null, 2)}\n`
      );
      if (fresh.length) {
        console.log(`news: ${fresh.length} event${fresh.length === 1 ? "" : "s"} on ${tipDate}`);
      }
      if (!opts.skipNewsOdds) {
        const { loadOddsApiKey } = await import("./lib/env.js");
        const apiKey = newsOddsLiveEnabled() ? loadOddsApiKey(rootDir) : undefined;
        if (fresh.length && apiKey) {
          const budgetPath = path.join(outDir, "news-odds-budget.json");
          const budget = newsBudgetForDay(
            fs.existsSync(budgetPath)
              ? (JSON.parse(fs.readFileSync(budgetPath, "utf8")) as { date: string; spent: number })
              : null,
            now
          );
          const { fetchOddsForEventMarkets } = await import("./fetch/odds-events.js");
          const pull = await executeNewsOddsPull({
            eventIds: [...new Set(fresh.map((e) => e.gameId))],
            markets: NEWS_ODDS_MARKETS,
            spentToday: budget.spent,
            creditsRemaining: (() => {
              try {
                const cache = JSON.parse(
                  fs.readFileSync(path.join(outDir, "odds-cache.json"), "utf8")
                ) as { creditsRemaining?: number };
                return typeof cache.creditsRemaining === "number" ? cache.creditsRemaining : null;
              } catch {
                return null;
              }
            })(),
            fetchMarket: async (eventId, market) => {
              await fetchOddsForEventMarkets(apiKey, eventId, [market]);
              return [];
            },
          });
          budget.spent += pull.credits;
          fs.writeFileSync(budgetPath, `${JSON.stringify(budget)}\n`);
          console.log(
            `news odds: ${pull.credits} credits (not scout) · ${pull.calls.length} markets`
          );
        }
      }
    } catch (err) {
      console.warn("news-watch failed:", err instanceof Error ? err.message : err);
    }
  }

  backfillCurrentInjuryStatusFields(outDir, dates, teamPlayerIdsFromCache(slate, gameCache), now);

  const fpAfter = injuryJsonFingerprint(outDir, dates);
  const changed = fpBefore !== fpAfter;
  console.log(`injury-sweep: injuries ${changed ? "changed" : "unchanged"}`);
  await runClvPretip(slate);
    if (!opts.skipNotify && process.env.INJURY_SWEEP_SKIP_NOTIFY !== "1") {
      const { runNotify } = await import("./notify.js");
      await runNotify({
        source: "injury-sweep",
        injuryOnly: true,
        fastInjuryFormat: opts.fastInjuryNotify === true,
      });
    }
    finishSweepRun(outDir, source, now);
    if (changed) {
      process.env.INJURY_JSON_CHANGED = "1";
    }
    logNextSlateRolloverAlerts(slate, now);
  } catch (e) {
    abortSweepLock(outDir, source);
    throw e;
  }
}

async function main(): Promise<void> {
  await runInjurySweep();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});