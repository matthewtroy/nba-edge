import type { InjuryEntry, PickLeg } from "@lib/types";
import {
  buildBeneficiaryRowsForInjury,
  missingBeneficiaryReason,
  type BeneficiaryRow,
} from "@lib/injury-beneficiary-board";
import type { PlayerGameLog } from "@lib/types";
import { logsForModelRates } from "@lib/baseline";

type Props = {
  injury: InjuryEntry;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  onLegId?: (legId: string) => void;
};

export function InjuryBeneficiaryPanel({
  injury,
  injuries,
  picks,
  logsByPlayer,
  teamPlayerIdsByTeam,
  onLegId,
}: Props) {
  const rows = buildBeneficiaryRowsForInjury(injury, {
    injuries,
    picks,
    logsByPlayer,
    teamPlayerIdsByTeam,
  });
  const logs = logsForModelRates(logsByPlayer.get(injury.playerId) ?? []);
  const seasonMin =
    logs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, logs.length);
  const missing = missingBeneficiaryReason(injury, seasonMin);
  const showPanel =
    injury.status === "Out" ||
    injury.status === "Doubtful" ||
    (injury.status === "Questionable" && rows.length > 0);
  if (!showPanel && !missing) return null;
  if (!rows.length && !missing) return null;

  return (
    <BeneficiarySection injury={injury} rows={rows} missing={missing} onLegId={onLegId} />
  );
}

function BeneficiarySection({
  injury,
  rows,
  missing,
  onLegId,
}: {
  injury: InjuryEntry;
  rows: BeneficiaryRow[];
  missing: string | null;
  onLegId?: (legId: string) => void;
}) {
  return (
    <div className="mt-1.5" data-testid={`injury-beneficiary-${injury.playerId}`}>
      {injury.status === "Questionable" && rows.length ? (
        <p className="text-[10px] text-white/40 mb-1">If out — beneficiaries</p>
      ) : null}
      {rows.length ? (
        <ul className="space-y-1">
          {rows.map((r) => (
            <BeneficiaryRow key={`${r.injuryPlayerId}:${r.beneficiaryId}`} row={r} onLegId={onLegId} />
          ))}
        </ul>
      ) : null}
      {missing ? <p className="text-[11px] text-amber-300/70 mt-1">{missing}</p> : null}
    </div>
  );
}

function splitDetail(row: BeneficiaryRow): string | null {
  if (!row.split || row.projected) {
    return row.projected ? "projected, no games yet" : null;
  }
  const w = row.split.without;
  const p = row.split.with;
  const parts = [
    `MISSED ${w.label} min ${w.mins.toFixed(1)} pts ${w.pts.toFixed(1)} vs PLAYED ${p.label} min ${p.mins.toFixed(1)} pts ${p.pts.toFixed(1)}`,
  ];
  if (w.usagePct != null && p.usagePct != null) {
    parts.push(`usage ${w.usagePct}% / ${p.usagePct}%`);
  }
  if (w.fga != null && p.fga != null) {
    parts.push(`FGA ${w.fga.toFixed(1)} / ${p.fga.toFixed(1)}`);
  }
  if (w.fg3a != null && p.fg3a != null) {
    parts.push(`3PA ${w.fg3a.toFixed(1)} / ${p.fg3a.toFixed(1)}`);
  }
  return parts.join(" · ");
}

function BeneficiaryRow({
  row,
  onLegId,
}: {
  row: BeneficiaryRow;
  onLegId?: (legId: string) => void;
}) {
  const splitLine = splitDetail(row);
  return (
    <li className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-[11px]">
      <button
        type="button"
        className="w-full text-left"
        disabled={!row.legId || !onLegId}
        onClick={() => row.legId && onLegId?.(row.legId)}
      >
        <span className="font-medium text-white/90">{row.beneficiaryName}</span>{" "}
        <span className="text-emerald-400/85">+{row.risingStats.join("/")}</span>
        <span className="text-white/40"> · {row.freshness}</span>
      </button>
      {splitLine ? <p className="text-white/45 mt-0.5">{splitLine}</p> : null}
      {row.causeLine ? (
        <p className="text-white/55 mt-0.5" data-testid="beneficiary-cause">
          {row.causeLine}
        </p>
      ) : null}
      {row.riskLine ? (
        <p className="text-red-400/70 mt-0.5" data-testid="beneficiary-risk">
          Risks: {row.riskLine}
        </p>
      ) : null}
    </li>
  );
}