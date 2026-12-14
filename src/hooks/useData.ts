import { useEffect, useRef, useState } from "react";
import { mergeViewerBundleOnRefresh } from "@lib/viewer-bundle-freeze";
import { freezeInjuriesAtTip } from "@lib/injury-tip-freeze";
import { mergeInjuriesReportTime } from "@lib/injury-tip-freeze";
import { attachInjuriesToSlate, dedupeInjurySlateRows } from "@lib/injury-slate-merge";
import type {
  SlateGame,
  InjuryEntry,
  PickLeg,
  MultiBet,
  MultiNotBuilt,
  MetaJson,
  HistoryJson,
} from "@lib/types";
import type { ResultsJson } from "@lib/results-types";
import type { OfficialCardFile } from "@lib/official-card-time";
import type { DataIndexFile } from "@lib/data-index";
import { isForwardPreviewSlate, slateGamesFromIndexPreviews } from "@lib/slate-preview";
import { DataLoadError, type DataLoadKind } from "@lib/data-load-error";
import type { InjuryStatusHistoryFile } from "@lib/injury-status-history-ui";
import { INJURY_STATUS_HISTORY_FILE } from "@lib/injury-status-history-ui";
import type { ClvStoreFile } from "@lib/clv-store-ui";
import { CLV_STORE_FILE } from "@lib/clv-store-ui";
import type { SweepMetaFile } from "@lib/sweep-meta-ui";
import { SWEEP_META_FILE } from "@lib/sweep-meta-ui";
import type { ScoutMetaFile } from "@lib/scout-budget-ui";
import { SCOUT_META_FILE } from "@lib/scout-budget-ui";
import type { OddsCacheFile } from "@lib/odds-cache-file";
import type { GameLogCacheFile } from "@lib/game-log-cache-ui";
import type { BetScorecard } from "@lib/bet-scorecard";
import type { BreakingAngle } from "@lib/breaking-angles";
import type { LikelyAbsence } from "@lib/likely-absences";
import type { PrePublishAuditReport } from "@lib/pre-publish-audit";
import {
  LIVE_DATA_CACHE_TTL_MS,
  fetchLiveIndex,
  fetchLiveInjuriesForSlate,
  fetchLiveNewsEventsForSlate,
} from "@lib/live-data-source";
import type { NewsEvent } from "@lib/news-events";
import {
  hydratePickIndex,
  type PickIndexLeg,
  type PicksPlayersFile,
} from "@lib/picks-viewer-bundle";
import {
  mergeResultsViewerFiles,
  type ResultsDetailsJson,
  type ResultsSummaryJson,
} from "@lib/results-viewer-bundle";
import { fetchDataJsonCached } from "../lib/data-json-cache";
import { readSlateBundleCache, writeSlateBundleCache } from "../lib/slate-bundle-cache";

export interface DataBundle {
  index: DataIndexFile | null;
  selectedDate: string;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  multis: MultiBet[];
  multisNotBuilt: MultiNotBuilt[];
  officialCard: OfficialCardFile | null;
  meta: MetaJson & { whatChanged?: string[] };
  history: HistoryJson;
  injuryStatusHistory: InjuryStatusHistoryFile | null;
  results: ResultsJson | null;
  betScorecard?: BetScorecard | null;
  breakingAngles?: BreakingAngle[];
  beforeTheNews?: LikelyAbsence[];
  clvStore: ClvStoreFile | null;
  sweepMeta: SweepMetaFile | null;
  scoutMeta: ScoutMetaFile | null;
  gameLogCache: GameLogCacheFile | null;
  oddsCacheCreditsRemaining?: number;
  loading: boolean;
  error?: string;
  errorKind?: DataLoadKind;
  /** Index forward games only — slate folder not on disk yet. */
  previewSlate?: boolean;
  prePublishAudit?: PrePublishAuditReport | null;
  newsEvents?: NewsEvent[];
  injuriesFromDataBranch?: boolean;
  pickPlayers?: PicksPlayersFile | null;
  resultsDetailsLoaded?: boolean;
}

function parseMultisJson(raw: unknown): { bets: MultiBet[]; notBuilt: MultiNotBuilt[] } {
  if (Array.isArray(raw)) {
    return { bets: raw as MultiBet[], notBuilt: [] };
  }
  const obj = raw as { bets?: MultiBet[]; notBuilt?: MultiNotBuilt[] };
  return {
    bets: obj.bets ?? [],
    notBuilt: obj.notBuilt ?? [],
  };
}

const dataBase = `${import.meta.env.BASE_URL}data/`;

async function fetchDataJson<T>(file: string, version: string): Promise<T> {
  const url = `${dataBase}${file}?v=${encodeURIComponent(version)}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    const kind = res.status === 404 ? "missing" : "network";
    throw new DataLoadError(kind);
  }
  return res.json() as Promise<T>;
}

export function useData(selectedDate: string, includeAdminExtras = false): DataBundle {
  const [liveRefreshTick, setLiveRefreshTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(
      () => setLiveRefreshTick((n) => n + 1),
      LIVE_DATA_CACHE_TTL_MS
    );
    return () => window.clearInterval(id);
  }, []);

  const lastBundleRef = useRef<{
    date: string;
    slate: SlateGame[];
    picks: PickLeg[];
    multis: MultiBet[];
    injuries: InjuryEntry[];
  } | null>(null);
  const [state, setState] = useState<DataBundle>({
    index: null,
    selectedDate,
    slate: [],
    injuries: [],
    picks: [],
    multis: [],
    multisNotBuilt: [],
    officialCard: null,
    meta: { lastUpdated: "", sources: {}, slateSize: 0 },
    history: { legs: [], multis: [], calibration: [] },
    injuryStatusHistory: null,
    results: null,
    clvStore: null,
    sweepMeta: null,
    scoutMeta: null,
    gameLogCache: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setState((s) => ({
        ...s,
        loading: s.index == null && s.slate.length === 0,
        selectedDate,
        error: undefined,
      }));
      let index: DataIndexFile | null = null;
      try {
        index = await fetchLiveIndex();
        if (!index) {
          try {
            index = await fetchDataJson<DataIndexFile>("index.json", String(Date.now()));
          } catch {
            index = null;
          }
        }

        const dateKey = selectedDate || index?.defaultDate;
        const prefix = index && dateKey ? `${dateKey}/` : "";

        const meta = await fetchDataJson<MetaJson & { whatChanged?: string[] }>(
          `${prefix}meta.json`,
          dateKey || "bootstrap"
        );
        const v = meta.lastUpdated || "0";
        const cachedHit = dateKey
          ? readSlateBundleCache(dateKey, v, includeAdminExtras)
          : null;
        if (cachedHit && !cancelled) {
          setState({
            ...cachedHit,
            index,
            selectedDate: dateKey ?? "",
            loading: false,
            resultsDetailsLoaded: cachedHit.resultsDetailsLoaded ?? true,
          });
          return;
        }
        const liveInjuries =
          dateKey != null && dateKey.length > 0
            ? await fetchLiveInjuriesForSlate(dateKey)
            : null;
        const liveNews =
          dateKey != null && dateKey.length > 0
            ? await fetchLiveNewsEventsForSlate(dateKey)
            : null;
        const fetchCached = <T,>(file: string, ver: string): Promise<T> =>
          fetchDataJsonCached<T>(fetchDataJson, file, ver);

        const playersLoad = fetchCached<PicksPlayersFile>(`${prefix}players.json`, v).catch(
          () => null
        );
        const [
          slate,
          bundledInjuries,
          picksIndexOrNull,
          picksLegacyOrNull,
          multisRaw,
          history,
          injuryStatusHistory,
          gameLogCache,
        ] = await Promise.all([
          fetchCached<SlateGame[]>(`${prefix}slate.json`, v),
          fetchCached<InjuryEntry[]>(`${prefix}injuries.json`, v),
          fetchCached<PickIndexLeg[]>(`${prefix}picks-index.json`, v).catch(() => null),
          fetchCached<PickLeg[]>(`${prefix}picks.json`, v).catch(() => null),
          fetchCached<unknown>(`${prefix}multis.json`, v),
          fetchCached<HistoryJson>("history.json", v),
          fetchCached<InjuryStatusHistoryFile>(INJURY_STATUS_HISTORY_FILE, v).catch(
            () => null
          ),
          fetchCached<GameLogCacheFile>("game-log-cache.json", v).catch(() => null),
        ]);
        let picks: PickLeg[];
        let pickPlayers: PicksPlayersFile | null = null;
        let picksIndexRows: PickIndexLeg[] | null = null;
        if (
          picksIndexOrNull != null &&
          (picksIndexOrNull.length > 0 || picksLegacyOrNull == null)
        ) {
          picksIndexRows = picksIndexOrNull;
          picks = hydratePickIndex(picksIndexOrNull, null);
        } else if (picksLegacyOrNull) {
          picks = picksLegacyOrNull;
        } else {
          throw new DataLoadError("missing");
        }
        const injuries = liveInjuries ?? bundledInjuries;
        const injuriesFromDataBranch = liveInjuries != null;
        const newsEvents = liveNews ?? undefined;
        let results: ResultsJson | null = null;
        let resultsDetailsLoaded = false;
        let resultsSummary: ResultsSummaryJson | null = null;
        try {
          resultsSummary = await fetchCached<ResultsSummaryJson>("results-summary.json", v);
          results = mergeResultsViewerFiles(resultsSummary, null) as ResultsJson;
        } catch {
          try {
            results = await fetchCached<ResultsJson>("results.json", v);
            resultsDetailsLoaded = true;
          } catch {
            results = null;
          }
        }
        let betScorecard: BetScorecard | null = null;
        try {
          betScorecard = await fetchDataJson<BetScorecard>("bet-scorecard.json", v);
        } catch {
          betScorecard = null;
        }
        let breakingAngles: BreakingAngle[] = [];
        try {
          const raw = await fetchDataJson<BreakingAngle[] | { angles?: BreakingAngle[] }>(
            `${prefix}breaking-angles.json`,
            v
          );
          breakingAngles = Array.isArray(raw) ? raw : raw.angles ?? [];
        } catch {
          breakingAngles = [];
        }
        let beforeTheNews: LikelyAbsence[] = [];
        try {
          beforeTheNews = await fetchDataJson<LikelyAbsence[]>(`${prefix}before-the-news.json`, v);
          if (!Array.isArray(beforeTheNews)) beforeTheNews = [];
        } catch {
          beforeTheNews = [];
        }
        let clvStore: ClvStoreFile | null = null;
        try {
          clvStore = await fetchDataJson<ClvStoreFile>(CLV_STORE_FILE, v);
        } catch {
          clvStore = null;
        }
        let sweepMeta: SweepMetaFile | null = null;
        let scoutMeta: ScoutMetaFile | null = null;
        let oddsCacheCreditsRemaining: number | undefined;
        let prePublishAudit: PrePublishAuditReport | null = null;
        if (includeAdminExtras) {
          try {
            sweepMeta = await fetchDataJson<SweepMetaFile>(SWEEP_META_FILE, v);
          } catch {
            sweepMeta = null;
          }
          try {
            scoutMeta = await fetchDataJson<ScoutMetaFile>(SCOUT_META_FILE, v);
          } catch {
            scoutMeta = null;
          }
          try {
            const oddsCache = await fetchDataJson<OddsCacheFile>("odds-cache.json", v);
            oddsCacheCreditsRemaining = oddsCache.creditsRemaining;
          } catch {
            oddsCacheCreditsRemaining = undefined;
          }
          try {
            prePublishAudit = await fetchDataJson<PrePublishAuditReport>(
              `${prefix}pre-publish-audit.json`,
              v
            );
          } catch {
            prePublishAudit = null;
          }
        }
        const { bets, notBuilt } = parseMultisJson(multisRaw);
        let officialCard: OfficialCardFile | null = null;
        try {
          officialCard = await fetchDataJson<OfficialCardFile>(
            `${prefix}official-card.json`,
            v
          );
        } catch {
          /* no lock yet */
        }
        if (!cancelled) {
          const date = dateKey ?? "";
          const prev = lastBundleRef.current;
          let slateOut = slate;
          let picksOut = picks;
          let multisOut = bets;
          let injuriesOut = dedupeInjurySlateRows(
            mergeInjuriesReportTime(attachInjuriesToSlate(injuries, slate))
          );
          if (
            prev &&
            prev.date === date &&
            prev.slate.length &&
            (prev.picks.length || picks.length)
          ) {
            const merged = mergeViewerBundleOnRefresh({
              previous: {
                slate: prev.slate,
                picks: prev.picks,
                multis: prev.multis,
              },
              incoming: { slate, picks, multis: bets },
            });
            slateOut = merged.slate;
            picksOut = merged.picks;
            multisOut = merged.multis;
          }
          const atTipSeed = meta.injuriesAtTip?.length
            ? meta.injuriesAtTip
            : officialCard?.injuries;
          const injuryHistory =
            prev && prev.date === date
              ? [...prev.injuries, ...injuries]
              : [...(atTipSeed ?? []), ...injuries];
          injuriesOut = freezeInjuriesAtTip(
            injuryHistory,
            injuriesOut,
            slateOut,
            new Date()
          );
          lastBundleRef.current = {
            date,
            slate: slateOut,
            picks: picksOut,
            multis: multisOut,
            injuries: injuriesOut,
          };
          setState({
            index,
            selectedDate: date,
            slate: slateOut,
            injuries: injuriesOut,
            picks: picksOut,
            multis: multisOut,
            multisNotBuilt: notBuilt,
            officialCard,
            meta,
            history,
            injuryStatusHistory,
            results,
            betScorecard,
            breakingAngles,
            beforeTheNews,
            clvStore,
            sweepMeta,
            scoutMeta,
            gameLogCache,
            oddsCacheCreditsRemaining,
            prePublishAudit,
            newsEvents,
            injuriesFromDataBranch,
            pickPlayers,
            resultsDetailsLoaded,
            loading: false,
          });
          writeSlateBundleCache(date, v, includeAdminExtras, {
            slate: slateOut,
            injuries: injuriesOut,
            picks: picksOut,
            multis: multisOut,
            multisNotBuilt: notBuilt,
            officialCard,
            meta,
            history,
            injuryStatusHistory,
            results,
            betScorecard,
            breakingAngles,
            beforeTheNews,
            clvStore,
            sweepMeta,
            scoutMeta,
            gameLogCache,
            oddsCacheCreditsRemaining,
            prePublishAudit,
            newsEvents,
            injuriesFromDataBranch,
            pickPlayers,
            resultsDetailsLoaded,
            index,
          });
          if (picksIndexRows) {
            playersLoad.then((players) => {
              if (cancelled || !players) return;
              const hydrated = hydratePickIndex(picksIndexRows!, players);
              setState((s) =>
                s.selectedDate === date ? { ...s, picks: hydrated, pickPlayers: players } : s
              );
              const cached = readSlateBundleCache(date, v, includeAdminExtras);
              if (cached) {
                writeSlateBundleCache(date, v, includeAdminExtras, {
                  ...cached,
                  picks: hydrated,
                  pickPlayers: players,
                });
              }
            });
          }
          if (resultsSummary && !resultsDetailsLoaded) {
            fetchCached<ResultsDetailsJson>("results-details.json", v)
              .then((details) => {
                if (cancelled) return;
                const full = mergeResultsViewerFiles(resultsSummary!, details) as ResultsJson;
                setState((s) => ({
                  ...s,
                  results: full,
                  resultsDetailsLoaded: true,
                }));
                const cached = readSlateBundleCache(date, v, includeAdminExtras);
                if (cached) {
                  writeSlateBundleCache(date, v, includeAdminExtras, {
                    ...cached,
                    results: full,
                    resultsDetailsLoaded: true,
                  });
                }
              })
              .catch(() => {
                if (!cancelled) {
                  setState((s) => ({ ...s, resultsDetailsLoaded: true }));
                }
              });
          }
        }
      } catch (e) {
        if (!cancelled) {
          const kind =
            e instanceof DataLoadError
              ? e.kind
              : e instanceof TypeError
                ? "network"
                : "unknown";
          const dateKey = selectedDate || index?.defaultDate || "";
          if (
            index &&
            dateKey &&
            isForwardPreviewSlate(index, dateKey, true)
          ) {
            const previewGames = slateGamesFromIndexPreviews(index.games);
            setState({
              index,
              selectedDate: dateKey,
              slate: previewGames,
              injuries: [],
              picks: [],
              multis: [],
              multisNotBuilt: [],
              officialCard: null,
              meta: {
                lastUpdated: index.updatedAt,
                sources: {},
                slateSize: previewGames.length,
              },
              history: { legs: [], multis: [], calibration: [] },
              injuryStatusHistory: null,
              results: null,
              clvStore: null,
              sweepMeta: null,
              scoutMeta: null,
              gameLogCache: null,
              loading: false,
              previewSlate: true,
            });
            return;
          }
          setState((s) => ({
            ...s,
            loading: false,
            errorKind: kind,
            error: kind,
          }));
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, includeAdminExtras, liveRefreshTick]);

  return state;
}

export async function loadDataIndex(): Promise<DataIndexFile | null> {
  const live = await fetchLiveIndex();
  if (live) return live;
  try {
    return await fetchDataJson<DataIndexFile>("index.json", String(Date.now()));
  } catch {
    return null;
  }
}