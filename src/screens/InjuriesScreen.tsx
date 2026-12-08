import { useEffect, useMemo, useState } from "react";
import type { DataBundle } from "../hooks/useData";
import { sydneyTimeFromIso, viewerTimeFromIso } from "../utils/format";
import {
  clearQuestionableAsOutStorage,
  groupInjuryBlocksByGame,
  standaloneInjuryBlocks,
} from "@lib/injuries-standalone";
import { filterInjuryBlocks } from "@lib/injuries-search";
import { injuryShowsIfOutScenarioLabel } from "@lib/injury-display";
import { InjuryStatusTransition } from "../components/InjuryStatusTransition";
import {
  InjuryBeneficiaryPanel,
  injuryHasBeneficiaryEvidence,
} from "../components/InjuryBeneficiaryPanel";
import { DateSwitcher } from "../components/DateSwitcher";
import { useAdminMode } from "../hooks/useAdminMode";
import {
  logsByPlayerFromCache,
  namesByPlayerFromCache,
  positionsByPlayerFromCache,
  teamPlayerIdsByTeamFromCache,
} from "@lib/game-log-cache-ui";
import { injuryRowKey, type UnseenInjuryHighlight } from "@lib/injuries-tab-seen";
import type { InjuryWhatsNewItem } from "@lib/injuries-whats-new";
import { InjuriesWhatsNew } from "../components/InjuriesWhatsNew";
import {
  injuriesTabNbaReportIso,
  injuriesTabUpdatedIso,
} from "@lib/injuries-tab-header";

interface Props {
  data: DataBundle;
  slateDate: string;
  todayDate: string;
  tomorrowDate: string | null;
  viewerTodayYmd: string;
  settledTabLabel?: string | null;
  viewerTimeZone?: string;
  onSlateDateChange: (d: string) => void;
  viewerEmail?: string | null;
  unseenByKey?: Map<string, UnseenInjuryHighlight>;
  whatsNew?: InjuryWhatsNewItem[];
}

function teamAbbr(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1]! : name;
}

export function InjuriesScreen({
  data,
  slateDate,
  todayDate,
  tomorrowDate,
  viewerTodayYmd,
  settledTabLabel,
  viewerTimeZone,
  onSlateDateChange,
  viewerEmail,
  unseenByKey,
  whatsNew = [],
}: Props) {
  useEffect(() => {
    clearQuestionableAsOutStorage();
  }, []);

  const now = useMemo(() => new Date(), []);
  const [search, setSearch] = useState("");
  const [pendingScrollKey, setPendingScrollKey] = useState<string | null>(null);
  const isAdmin = useAdminMode(viewerEmail);

  const logsByPlayer = useMemo(
    () => logsByPlayerFromCache(data.gameLogCache),
    [data.gameLogCache]
  );
  const teamPlayerIdsByTeam = useMemo(
    () => teamPlayerIdsByTeamFromCache(data.gameLogCache),
    [data.gameLogCache]
  );
  const namesByPlayer = useMemo(
    () => namesByPlayerFromCache(data.gameLogCache),
    [data.gameLogCache]
  );
  const positionByPlayer = useMemo(
    () => positionsByPlayerFromCache(data.gameLogCache),
    [data.gameLogCache]
  );

  const blocks = useMemo(
    () =>
      standaloneInjuryBlocks({
        today: {
          slate: data.slate,
          injuries: data.injuries,
          injuriesAtTip: data.meta.injuriesAtTip,
        },
        next: null,
        now,
      }),
    [data.slate, data.injuries, data.meta.injuriesAtTip, now]
  );

  const visibleBlocks = useMemo(
    () => filterInjuryBlocks(blocks, search),
    [blocks, search]
  );

  const gameGroups = useMemo(
    () => groupInjuryBlocksByGame(visibleBlocks, data.slate),
    [visibleBlocks, data.slate]
  );

  const injuriesUpdatedIso = useMemo(
    () => injuriesTabUpdatedIso(data.injuries),
    [data.injuries]
  );
  const nbaReportIso = useMemo(
    () => injuriesTabNbaReportIso(data.injuries),
    [data.injuries]
  );

  const handleWhatsNewSelect = (item: InjuryWhatsNewItem) => {
    if (item.slateDate !== slateDate) onSlateDateChange(item.slateDate);
    setPendingScrollKey(item.injuryKey);
  };

  useEffect(() => {
    if (!pendingScrollKey) return;
    const el = document.querySelector(
      `[data-injury-row-key="${CSS.escape(pendingScrollKey)}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setPendingScrollKey(null);
    }
  }, [pendingScrollKey, slateDate, gameGroups]);

  return (
    <div className="pb-24">
      <DateSwitcher
        todayDate={todayDate}
        viewerTodayYmd={viewerTodayYmd}
        nextSlateDate={tomorrowDate}
        selected={slateDate}
        onSelect={onSlateDateChange}
        viewerTimeZone={viewerTimeZone}
        firstTabLabel={settledTabLabel}
        className="mb-3"
      />
      <h1 className="text-xl font-bold mb-1">Injuries</h1>
      <p
        className="text-xs text-white/45 mb-3"
        data-testid="injuries-tab-freshness"
      >
        {injuriesUpdatedIso ? (
          <>
            Updated {viewerTimeFromIso(injuriesUpdatedIso)}
            {nbaReportIso ? (
              <> · NBA report {viewerTimeFromIso(nbaReportIso)}</>
            ) : null}
          </>
        ) : (
          "Selected slate · Out / Doubtful / Questionable"
        )}
      </p>
      <InjuriesWhatsNew items={whatsNew} onSelect={handleWhatsNewSelect} />
      <div className="relative mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search player or team"
          className="w-full rounded-lg bg-white/[0.06] border border-white/[0.08] px-3 py-2 pr-9 text-sm text-white placeholder:text-white/40"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {search ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 text-lg leading-none px-1"
            onClick={() => setSearch("")}
          >
            ×
          </button>
        ) : null}
      </div>
      {gameGroups.length === 0 ? (
        <p className="text-sm text-white/50">
          {search.trim() ? "No matches" : "No injury rows for this slate."}
        </p>
      ) : (
        gameGroups.map((group) => {
          const matchup =
            group.awayTeam && group.homeTeam
              ? `${teamAbbr(group.awayTeam)} @ ${teamAbbr(group.homeTeam)}`
              : group.gameId;
          return (
            <section
              key={group.gameId}
              className="mb-4"
              data-testid="injury-game-group"
              data-game-id={group.gameId}
            >
              <div className="flex items-baseline justify-between gap-2 mb-2 px-0.5">
                <h2 className="text-sm font-semibold text-white/90">{matchup}</h2>
                <span className="text-[11px] text-white/45 shrink-0 tabular-nums">
                  {sydneyTimeFromIso(group.tipIso)}
                </span>
              </div>
              {group.teams.map((block) => (
                <div
                  key={`${block.gameId}:${block.teamId}`}
                  className="mb-2 bg-card rounded-xl px-3 py-3"
                  data-testid="injury-team-block"
                  data-team-id={block.teamId}
                >
                  <h3 className="text-sm font-semibold text-white/85 mb-2 truncate">
                    {block.teamName}
                  </h3>
                  <ul className="divide-y divide-white/[0.06]">
                    {block.injuries.map((inj) => {
                      const unseen = unseenByKey?.get(injuryRowKey(inj));
                      return (
                        <li
                          key={`${inj.playerId ?? inj.playerName}:${inj.status}`}
                          className={`py-2 first:pt-0 last:pb-0 rounded-lg -mx-1 px-1 ${
                            unseen ? "bg-accent-high/15" : ""
                          }`}
                          data-unseen={unseen ? "1" : undefined}
                          data-injury-row-key={injuryRowKey(inj)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-baseline gap-1.5 min-w-0">
                              <span className="text-sm font-medium truncate">
                                {inj.playerName}
                              </span>
                              {injuryShowsIfOutScenarioLabel(inj.status) ? (
                                <span
                                  className="text-[10px] text-white/40 shrink-0 font-normal"
                                  data-testid="injury-if-out-label"
                                >
                                  if out
                                </span>
                              ) : null}
                            </span>
                            <span className="shrink-0 inline-flex items-center gap-1">
                              {unseen ? (
                                <>
                                  <span className="rounded-full bg-accent-high/35 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    NEW
                                  </span>
                                  <span className="text-[10px] text-white/55 tabular-nums">
                                    {viewerTimeFromIso(new Date(unseen.atMs).toISOString())}
                                  </span>
                                </>
                              ) : null}
                              <InjuryStatusTransition
                                playerId={inj.playerId}
                                gameId={inj.gameId}
                                status={inj.status}
                                statusChangedAt={inj.statusChangedAt}
                                history={data.injuryStatusHistory}
                                now={now}
                                hasBeneficiaryEvidence={
                                  (inj.teammateEffects?.length ?? 0) > 0 ||
                                  injuryHasBeneficiaryEvidence({
                                    injury: inj,
                                    injuries: data.injuries,
                                    picks: data.picks,
                                    logsByPlayer,
                                    teamPlayerIdsByTeam,
                                    namesByPlayer,
                                    positionByPlayer,
                                  })
                                }
                              />
                            </span>
                          </div>
                          <p className="text-[11px] text-white/45 mt-0.5">
                            Latest update:{" "}
                            {viewerTimeFromIso(inj.reportTime ?? inj.updatedAt)} ({inj.source})
                          </p>
                          {isAdmin && inj.adminFlags?.length ? (
                            <p className="text-[11px] text-amber-300/80 mt-0.5">
                              {inj.adminFlags.join(" · ")}
                            </p>
                          ) : null}
                          <InjuryBeneficiaryPanel
                            injury={inj}
                            injuries={data.injuries}
                            picks={data.picks}
                            logsByPlayer={logsByPlayer}
                            teamPlayerIdsByTeam={teamPlayerIdsByTeam}
                            namesByPlayer={namesByPlayer}
                            positionByPlayer={positionByPlayer}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          );
        })
      )}
    </div>
  );
}
