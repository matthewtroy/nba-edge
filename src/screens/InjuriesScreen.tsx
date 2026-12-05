import { useEffect, useMemo, useState } from "react";
import type { InjuryEntry } from "@lib/types";
import type { DataBundle } from "../hooks/useData";
import { useData } from "../hooks/useData";
import { sydneyTimeFromIso, viewerTimeFromIso } from "../utils/format";
import {
  clearQuestionableAsOutStorage,
  standaloneInjuryBlocks,
} from "@lib/injuries-standalone";
import { filterInjuryBlocks } from "@lib/injuries-search";
import { injuryShowsIfOutScenarioLabel } from "@lib/injury-display";
import { InjuryStatusTransition } from "../components/InjuryStatusTransition";
import {
  InjuryBeneficiaryPanel,
  injuryHasBeneficiaryEvidence,
} from "../components/InjuryBeneficiaryPanel";
import { useAdminMode } from "../hooks/useAdminMode";
import {
  logsByPlayerFromCache,
  namesByPlayerFromCache,
  positionsByPlayerFromCache,
  teamPlayerIdsByTeamFromCache,
} from "@lib/game-log-cache-ui";
import { injuryRowKey, type UnseenInjuryHighlight } from "@lib/injuries-tab-seen";

interface Props {
  data: DataBundle;
  todayDate: string;
  tomorrowDate: string | null;
  viewerEmail?: string | null;
  unseenByKey?: Map<string, UnseenInjuryHighlight>;
}

function teamAbbr(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1]! : name;
}

export function InjuriesScreen({
  data,
  todayDate,
  tomorrowDate,
  viewerEmail,
  unseenByKey,
}: Props) {
  useEffect(() => {
    clearQuestionableAsOutStorage();
  }, []);

  const nextBundle = useData(tomorrowDate ?? todayDate);
  const now = useMemo(() => new Date(), []);
  const [search, setSearch] = useState("");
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
  const allInjuries = useMemo(
    () => [...data.injuries, ...nextBundle.injuries],
    [data.injuries, nextBundle.injuries]
  );

  const blocks = useMemo(
    () =>
      standaloneInjuryBlocks({
        today: {
          slate: data.slate,
          injuries: data.injuries,
          injuriesAtTip: data.meta.injuriesAtTip,
        },
        next:
          tomorrowDate && tomorrowDate !== todayDate && !nextBundle.loading
            ? {
                slate: nextBundle.slate,
                injuries: nextBundle.injuries,
                injuriesAtTip: nextBundle.meta.injuriesAtTip,
              }
            : null,
        now,
      }),
    [data, nextBundle, tomorrowDate, todayDate, now]
  );

  const visibleBlocks = useMemo(
    () => filterInjuryBlocks(blocks, search),
    [blocks, search]
  );

  return (
    <div className="pb-24">
      <h1 className="text-xl font-bold mb-1">Injuries</h1>
      <p className="text-xs text-white/45 mb-3">
        Live list · teams A–Z · players by first name
      </p>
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
      {visibleBlocks.length === 0 ? (
        <p className="text-sm text-white/50">
          {search.trim() ? "No matches" : "No injury rows for this window."}
        </p>
      ) : (
        visibleBlocks.map((block) => {
          const game = [...data.slate, ...nextBundle.slate].find((g) => g.id === block.gameId);
          const matchup = game
            ? `${teamAbbr(game.awayTeam)} @ ${teamAbbr(game.homeTeam)}`
            : block.gameId;
          return (
            <section key={`${block.gameId}:${block.teamId}`} className="mb-3 bg-card rounded-xl px-3 py-3">
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <h2 className="text-sm font-semibold text-white/85 truncate">{block.teamName}</h2>
                <span className="text-[11px] text-white/45 shrink-0 tabular-nums">
                  {sydneyTimeFromIso(block.tipIso)} · {matchup}
                </span>
              </div>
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
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-sm font-medium truncate">{inj.playerName}</span>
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
                              injuries: allInjuries,
                              picks: [...data.picks, ...nextBundle.picks],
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
                      <p className="text-[11px] text-amber-300/80 mt-0.5">{inj.adminFlags.join(" · ")}</p>
                    ) : null}
                    <InjuryBeneficiaryPanel
                      injury={inj}
                      injuries={allInjuries}
                      picks={[...data.picks, ...nextBundle.picks]}
                      logsByPlayer={logsByPlayer}
                      teamPlayerIdsByTeam={teamPlayerIdsByTeam}
                      namesByPlayer={namesByPlayer}
                      positionByPlayer={positionByPlayer}
                    />
                  </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}