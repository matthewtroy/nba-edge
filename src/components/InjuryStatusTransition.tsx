import type { InjuryStatus } from "@lib/types";
import type { InjuryStatusHistoryFile } from "@lib/injury-status-history-ui";
import { statusTransitionOnLatestReport } from "@lib/injury-status-history-ui";
import { InjuryStatusBadge, injuryStatusForPlayer } from "./InjuryStatusBadge";

function plainStatus(status: InjuryStatus): string {
  return status;
}

function transitionColor(
  to: InjuryStatus,
  hasBeneficiaryEvidence: boolean
): string {
  if (hasBeneficiaryEvidence) return "text-price-green/90";
  if (to === "Out" || to === "Doubtful") return "text-red-400/75";
  return "text-white/50";
}

export function InjuryStatusTransition({
  playerId,
  gameId,
  status,
  statusChangedAt,
  history,
  now,
  hasBeneficiaryEvidence = false,
}: {
  playerId: string;
  gameId?: string;
  status?: InjuryStatus;
  statusChangedAt?: string;
  history?: InjuryStatusHistoryFile | null;
  now: Date;
  hasBeneficiaryEvidence?: boolean;
}) {
  const transition = statusTransitionOnLatestReport(
    history,
    { playerId, gameId, status, statusChangedAt },
    now
  );
  const current = status ?? transition?.toStatus;
  if (transition && current) {
    const label = `${plainStatus(transition.fromStatus)} → ${plainStatus(current)}`;
    return (
      <span
        className={`text-[11px] font-medium shrink-0 ${transitionColor(
          current,
          hasBeneficiaryEvidence
        )}`}
        data-testid="injury-status-transition"
      >
        {label}
      </span>
    );
  }
  return <InjuryStatusBadge status={current} />;
}

export { injuryStatusForPlayer };