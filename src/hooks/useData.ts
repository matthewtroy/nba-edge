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
  type PicksPlayersFile,
} from "@lib/picks-viewer-bundle";
import {
  mergeResultsViewerFiles,
  type ResultsDetailsJson,
  type ResultsSummaryJson,
} from "@lib/results-viewer-bundle";
import { fetchDataJsonCached } from "../lib/data-json-cache";
import { fetchVersionedDataJson } from "../lib/fetch-data-json";
import { loadViewerPicks } from "../lib/picks-json-load";
import {
  readSlateBundleCache,
  writeSlateBundleCache,
  type SlateBundleProfile,
} from "../lib/slate-bundle-cache";
import { viewerSlateVersion } from "../lib/viewer-slate-version";

export type UseDataProfile = SlateBundleProfile;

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
  /** False once Today-style core files are ready (full profile defers game log and extras). */
  loadingCore: boolean;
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
  return fetchVersionedDataJson<T>(dataBase, file, version);
}

function emptyBundleBase(selectedDate: string): DataBundle {
  return {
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
    loadingCore: true,
  };
}

export function useData(
  selectedDate: string,
  includeAdminExtras = false,
  profile: UseDataProfile = "full"
): DataBundle {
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
  const [state, setState] = useState<DataBundle>(() => emptyBundleBase(selectedDate));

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

        const dateKey = selectedDate || index?.defaultDate || "";
        const prefix = index && dateKey ? `${dateKey}/` : "";
        const versionHint = viewerSlateVersion(index, dateKey);
        const fetchCached = <T,>(file: string, ver: string): Promise<T> =>
          fetchDataJsonCached<T>(fetchDataJson, file, ver);

        const cachedHit = dateKey
          ? readSlateBundleCache(dateKey, versionHint, includeAdminExtras, profile)
          : null;
        if (cachedHit && !cancelled) {
          const liveInjuries =
            dateKey.length > 0 ? await fetchLiveInjuriesForSlate(dateKey) : null;
          let injuriesOut = cachedHit.injuries;
          if (liveInjuries) {
            injuriesOut = dedupeInjurySlateRows(
              mergeInjuriesReportTime(attachInjuriesToSlate(liveInjuries, cachedHit.slate))
            );
            injuriesOut = freezeInjuriesAtTip(
              [...cachedHit.injuries, ...liveInjuries],
              injuriesOut,
              cachedHit.slate,
              new Date()
            );
          }
          setState({
            ...cachedHit,
            index,
            injuries: injuriesOut,
            selectedDate: dateKey,
            loading: false,
            loadingCore: false,
            resultsDetailsLoaded: cachedHit.resultsDetailsLoaded ?? true,
            injuriesFromDataBranch: liveInjuries != null || cachedHit.injuriesFromDataBranch,
          });
          return;
        }

        const patchSlateBundleCache = (
          date: string,
          ver: string,
          bundle: Parameters<typeof writeSlateBundleCache>[4]
        ) => {
          writeSlateBundleCache(date, ver, includeAdminExtras, profile, bundle);
        };

        const finalizeInjuries = (
          date: string,
          slateRows: SlateGame[],
          injuryRows: InjuryEntry[],
          metaRow: MetaJson & { whatChanged?: string[] },
          officialCard: OfficialCardFile | null
        ): InjuryEntry[] => {
          let injuriesOut = dedupeInjurySlateRows(
            mergeInjuriesReportTime(attachInjuriesToSlate(injuryRows, slateRows))
          );
          const prev = lastBundleRef.current;
          const atTipSeed = metaRow.injuriesAtTip?.length
            ? metaRow.injuriesAtTip
            : officialCard?.injuries;
          const injuryHistory =
            prev && prev.date === date
              ? [...prev.injuries, ...injuryRows]
              : [...(atTipSeed ?? []), ...injuryRows];
          return freezeInjuriesAtTip(injuryHistory, injuriesOut, slateRows, new Date());
        };

        if (profile === "injuriesBadge") {
          const [liveInjuries, liveNews, slate, bundledInjuries, meta, gameLogCache, picksBundle] =
            await Promise.all([
              dateKey.length > 0
                ? fetchLiveInjuriesForSlate(dateKey)
                : Promise.resolve(null),
              dateKey.length > 0
                ? fetchLiveNewsEventsForSlate(dateKey)
                : Promise.resolve(null),
              fetchCached<SlateGame[]>(`${prefix}slate.json`, versionHint),
              fetchCached<InjuryEntry[]>(`${prefix}injuries.json`, versionHint),
              fetchCached<MetaJson & { whatChanged?: string[] }>(
                `${prefix}meta.json`,
                versionHint
              ),
              fetchCached<GameLogCacheFile>("game-log-cache.json", versionHint).catch(
                () => null
              ),
              loadViewerPicks(
                (file) => fetchCached(file, versionHint),
                prefix
              ),
            ]);
          const v = viewerSlateVersion(index, dateKey, meta.lastUpdated);
          if (
            picksBundle.picks.length === 0 &&
            picksBundle.picksIndexRows == null
          ) {
            throw new DataLoadError("missing");
          }
          const injuriesRaw = liveInjuries ?? bundledInjuries;
          const date = dateKey;
          const injuriesOut = finalizeInjuries(
            date,
            slate,
            injuriesRaw,
            meta,
            null
          );
          let picksOut = picksBundle.picks;
          if (!cancelled) {
            setState({
              index,
              selectedDate: date,
              slate,
              injuries: injuriesOut,
              picks: picksOut,
              multis: [],
              multisNotBuilt: [],
              officialCard: null,
              meta,
              history: { legs: [], multis: [], calibration: [] },
              injuryStatusHistory: null,
              results: null,
              betScorecard: null,
              breakingAngles: [],
              beforeTheNews: [],
              clvStore: null,
              sweepMeta: null,
              scoutMeta: null,
              gameLogCache,
              prePublishAudit: null,
              newsEvents: liveNews ?? undefined,
              injuriesFromDataBranch: liveInjuries != null,
              pickPlayers: picksBundle.pickPlayers,
              resultsDetailsLoaded: true,
              loading: false,
              loadingCore: false,
            });
            patchSlateBundleCache(date, v, {
              slate,
              injuries: injuriesOut,
              picks: picksOut,
              multis: [],
              multisNotBuilt: [],
              officialCard: null,
              meta,
              history: { legs: [], multis: [], calibration: [] },
              injuryStatusHistory: null,
              results: null,
              betScorecard: null,
              breakingAngles: [],
              beforeTheNews: [],
              clvStore: null,
              sweepMeta: null,
              scoutMeta: null,
              gameLogCache,
              newsEvents: liveNews ?? undefined,
              injuriesFromDataBranch: liveInjuries != null,
              pickPlayers: picksBundle.pickPlayers,
              resultsDetailsLoaded: true,
              index,
            });
            if (picksBundle.picksIndexRows) {
              void fetchCached<PicksPlayersFile>(`${prefix}players.json`, v)
                .catch(() => null)
                .then((players) => {
                  if (cancelled || !players) return;
                  const hydrated = hydratePickIndex(picksBundle.picksIndexRows!, players);
                  setState((s) =>
                    s.selectedDate === date
                      ? { ...s, picks: hydrated, pickPlayers: players }
                      : s
                  );
                  const cached = readSlateBundleCache(date, v, includeAdminExtras, profile);
                  if (cached) {
                    patchSlateBundleCache(date, v, {
                      ...cached,
                      picks: hydrated,
                      pickPlayers: players,
                    });
                  }
                });
            }
          }
          return;
        }

        const [
          liveInjuries,
          liveNews,
          slate,
          bundledInjuries,
          multisRaw,
          meta,
          officialCard,
          picksBundle,
        ] = await Promise.all([
          dateKey.length > 0 ? fetchLiveInjuriesForSlate(dateKey) : Promise.resolve(null),
          dateKey.length > 0 ? fetchLiveNewsEventsForSlate(dateKey) : Promise.resolve(null),
          fetchCached<SlateGame[]>(`${prefix}slate.json`, versionHint),
          fetchCached<InjuryEntry[]>(`${prefix}injuries.json`, versionHint),
          fetchCached<unknown>(`${prefix}multis.json`, versionHint),
          fetchCached<MetaJson & { whatChanged?: string[] }>(`${prefix}meta.json`, versionHint),
          fetchCached<OfficialCardFile>(`${prefix}official-card.json`, versionHint).catch(
            () => null
          ),
          loadViewerPicks((file) => fetchCached(file, versionHint), prefix),
        ]);
        const v = viewerSlateVersion(index, dateKey, meta.lastUpdated);
        if (picksBundle.picks.length === 0 && picksBundle.picksIndexRows == null) {
          throw new DataLoadError("missing");
        }
        const picks = picksBundle.picks;
        const picksIndexRows = picksBundle.picksIndexRows;
        const pickPlayers = picksBundle.pickPlayers;
        const injuries = liveInjuries ?? bundledInjuries;
        const injuriesFromDataBranch = liveInjuries != null;
        const newsEvents = liveNews ?? undefined;
        const { bets, notBuilt } = parseMultisJson(multisRaw);

        if (!cancelled) {
          const date = dateKey;
          const prev = lastBundleRef.current;
          let slateOut = slate;
          let picksOut = picks;
          let multisOut = bets;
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
          const injuriesOut = finalizeInjuries(
            date,
            slateOut,
            injuries,
            meta,
            officialCard
          );
          lastBundleRef.current = {
            date,
            slate: slateOut,
            picks: picksOut,
            multis: multisOut,
            injuries: injuriesOut,
          };
          const coreBundle = {
            index,
            selectedDate: date,
            slate: slateOut,
            injuries: injuriesOut,
            picks: picksOut,
            multis: multisOut,
            multisNotBuilt: notBuilt,
            officialCard,
            meta,
            history: state.history,
            injuryStatusHistory: state.injuryStatusHistory,
            results: state.results,
            betScorecard: state.betScorecard ?? null,
            breakingAngles: state.breakingAngles ?? [],
            beforeTheNews: state.beforeTheNews ?? [],
            clvStore: state.clvStore,
            sweepMeta: state.sweepMeta,
            scoutMeta: state.scoutMeta,
            gameLogCache: state.gameLogCache,
            oddsCacheCreditsRemaining: state.oddsCacheCreditsRemaining,
            prePublishAudit: state.prePublishAudit ?? null,
            newsEvents,
            injuriesFromDataBranch,
            pickPlayers,
            resultsDetailsLoaded: state.resultsDetailsLoaded ?? false,
            loading: true,
            loadingCore: false,
          };
          setState(coreBundle);
          patchSlateBundleCache(date, v, {
            slate: slateOut,
            injuries: injuriesOut,
            picks: picksOut,
            multis: multisOut,
            multisNotBuilt: notBuilt,
            officialCard,
            meta,
            history: coreBundle.history,
            injuryStatusHistory: coreBundle.injuryStatusHistory,
            results: coreBundle.results,
            betScorecard: coreBundle.betScorecard,
            breakingAngles: coreBundle.breakingAngles,
            beforeTheNews: coreBundle.beforeTheNews,
            clvStore: coreBundle.clvStore,
            sweepMeta: coreBundle.sweepMeta,
            scoutMeta: coreBundle.scoutMeta,
            gameLogCache: coreBundle.gameLogCache,
            oddsCacheCreditsRemaining: coreBundle.oddsCacheCreditsRemaining,
            prePublishAudit: coreBundle.prePublishAudit,
            newsEvents,
            injuriesFromDataBranch,
            pickPlayers,
            resultsDetailsLoaded: coreBundle.resultsDetailsLoaded,
            index,
          });

          const playersLoad = picksIndexRows
            ? fetchCached<PicksPlayersFile>(`${prefix}players.json`, v).catch(() => null)
            : Promise.resolve(null);

          void (async () => {
            try {
            const adminLoads = includeAdminExtras
              ? await Promise.all([
                  fetchCached<SweepMetaFile>(SWEEP_META_FILE, v).catch(() => null),
                  fetchCached<ScoutMetaFile>(SCOUT_META_FILE, v).catch(() => null),
                  fetchCached<OddsCacheFile>("odds-cache.json", v).catch(() => null),
                  fetchCached<PrePublishAuditReport>(`${prefix}pre-publish-audit.json`, v).catch(
                    () => null
                  ),
                ])
              : ([null, null, null, null] as const);

            const [
              history,
              injuryStatusHistory,
              gameLogCache,
              resultsSummary,
              resultsLegacy,
              betScorecard,
              breakingRaw,
              beforeTheNewsRaw,
              clvStore,
            ] = await Promise.all([
              fetchCached<HistoryJson>("history.json", v),
              fetchCached<InjuryStatusHistoryFile>(INJURY_STATUS_HISTORY_FILE, v).catch(
                () => null
              ),
              fetchCached<GameLogCacheFile>("game-log-cache.json", v).catch(() => null),
              fetchCached<ResultsSummaryJson>("results-summary.json", v).catch(() => null),
              fetchCached<ResultsJson>("results.json", v).catch(() => null),
              fetchCached<BetScorecard>("bet-scorecard.json", v).catch(() => null),
              fetchCached<BreakingAngle[] | { angles?: BreakingAngle[] }>(
                `${prefix}breaking-angles.json`,
                v
              ).catch(() => []),
              fetchCached<LikelyAbsence[]>(`${prefix}before-the-news.json`, v).catch(
                () => []
              ),
              fetchCached<ClvStoreFile>(CLV_STORE_FILE, v).catch(() => null),
            ]);

            if (cancelled) return;

            let results: ResultsJson | null = null;
            let resultsDetailsLoaded = false;
            if (resultsSummary) {
              results = mergeResultsViewerFiles(resultsSummary, null) as ResultsJson;
            } else if (resultsLegacy) {
              results = resultsLegacy;
              resultsDetailsLoaded = true;
            }

            const breakingAngles = Array.isArray(breakingRaw)
              ? breakingRaw
              : breakingRaw?.angles ?? [];
            const beforeTheNews = Array.isArray(beforeTheNewsRaw) ? beforeTheNewsRaw : [];
            const [sweepMeta, scoutMeta, oddsCache, prePublishAudit] = adminLoads;
            const oddsCacheCreditsRemaining = oddsCache?.creditsRemaining;

            setState((s) =>
              s.selectedDate === date
                ? {
                    ...s,
                    history,
                    injuryStatusHistory,
                    gameLogCache,
                    results,
                    betScorecard,
                    breakingAngles,
                    beforeTheNews,
                    clvStore,
                    sweepMeta,
                    scoutMeta,
                    oddsCacheCreditsRemaining,
                    prePublishAudit,
                    resultsDetailsLoaded,
                    loading: false,
                  }
                : s
            );

            const cached = readSlateBundleCache(date, v, includeAdminExtras, profile);
            patchSlateBundleCache(date, v, {
              ...(cached ?? {
                slate: slateOut,
                injuries: injuriesOut,
                picks: picksOut,
                multis: multisOut,
                multisNotBuilt: notBuilt,
                officialCard,
                meta,
                index,
              }),
              history,
              injuryStatusHistory,
              gameLogCache,
              results,
              betScorecard,
              breakingAngles,
              beforeTheNews,
              clvStore,
              sweepMeta,
              scoutMeta,
              oddsCacheCreditsRemaining,
              prePublishAudit,
              resultsDetailsLoaded,
            });

            if (resultsSummary && !resultsDetailsLoaded) {
              fetchCached<ResultsDetailsJson>("results-details.json", v)
                .then((details) => {
                  if (cancelled) return;
                  const full = mergeResultsViewerFiles(resultsSummary, details) as ResultsJson;
                  setState((s) =>
                    s.selectedDate === date
                      ? { ...s, results: full, resultsDetailsLoaded: true }
                      : s
                  );
                  const cachedAgain = readSlateBundleCache(date, v, includeAdminExtras, profile);
                  if (cachedAgain) {
                    patchSlateBundleCache(date, v, {
                      ...cachedAgain,
                      results: full,
                      resultsDetailsLoaded: true,
                    });
                  }
                })
                .catch(() => {
                  if (!cancelled) {
                    setState((s) =>
                      s.selectedDate === date ? { ...s, resultsDetailsLoaded: true } : s
                    );
                  }
                });
            }

            if (picksIndexRows) {
              const players = await playersLoad;
              if (cancelled || !players) return;
              const hydrated = hydratePickIndex(picksIndexRows, players);
              setState((s) =>
                s.selectedDate === date
                  ? { ...s, picks: hydrated, pickPlayers: players }
                  : s
              );
              const cachedAgain = readSlateBundleCache(date, v, includeAdminExtras, profile);
              if (cachedAgain) {
                patchSlateBundleCache(date, v, {
                  ...cachedAgain,
                  picks: hydrated,
                  pickPlayers: players,
                });
              }
            }
            } catch {
              if (!cancelled) {
                setState((s) => (s.selectedDate === date ? { ...s, loading: false } : s));
              }
            }
          })();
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
              loadingCore: false,
              previewSlate: true,
            });
            return;
          }
          setState((s) => ({
            ...s,
            loading: false,
            loadingCore: false,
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
  }, [selectedDate, includeAdminExtras, profile, liveRefreshTick]);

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