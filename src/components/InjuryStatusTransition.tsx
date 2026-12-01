import type { InjuryStatus } from "@lib/types";
import type { InjuryStatusHistoryFile } from "@lib/injury-status-history-ui";
import { statusTransitionOnLatestReport } from "@lib/injury-status-history-ui";
import { InjuryStatusBadge, injuryStatusForPlayer } from "./InjuryStatusBadge";

export function InjuryStatusTransition({
  playerId,
  gameId,
  status,
  statusChangedAt,
  history,
  now,
}: {
  playerId: string;
  gameId?: string;
  status?: InjuryStatus;
  statusChangedAt?: string;
  history?: InjuryStatusHistoryFile | null;
  now: Date;
}) {
  const transition = statusTransitionOnLatestReport(
    history,
    { playerId, gameId, status, statusChangedAt },
    now
  );
  const current = status ?? transition?.toStatus;
  if (transition && current) {
    return (
      <span className="inline-flex items-center gap-1 shrink-0">
        <InjuryStatusBadge status={transition.fromStatus} />
        <span className="text-white/35 text-[10px]" aria-hidden>
          →
        </span>
        <InjuryStatusBadge status={current} />
      </span>
    );
  }
  return <InjuryStatusBadge status={current} />;
}

export { injuryStatusForPlayer };