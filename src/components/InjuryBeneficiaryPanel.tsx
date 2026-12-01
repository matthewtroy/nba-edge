import type { InjuryEntry, PickLeg } from "@lib/types";
import { buildInjuryBeneficiaryRows } from "@lib/injury-beneficiary-board";
import type { PlayerGameLog } from "@lib/types";

type Props = {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  onLegId?: (legId: string) => void;
};

export function InjuryBeneficiaryPanel({
  injuries,
  picks,
  logsByPlayer,
  teamPlayerIdsByTeam,
  onLegId,
}: Props) {
  const rows = buildInjuryBeneficiaryRows({
    injuries,
    picks,
    logsByPlayer,
    teamPlayerIdsByTeam,
  });
  if (!rows.length) return null;

  const established = rows.filter((r) => r.freshness === "ESTABLISHED");
  const fresh = rows.filter((r) => r.freshness === "NEW");

  return (
    <section className="mb-4" data-testid="injury-beneficiary-board">
      <h2 className="text-sm font-semibold text-white/85 mb-2">If out — beneficiaries</h2>
      <ul className="space-y-2 mb-3">
        {fresh.map((r) => (
          <BeneficiaryRow key={`${r.injuryPlayerId}:${r.beneficiaryId}`} row={r} onLegId={onLegId} />
        ))}
      </ul>
      {established.length ? (
        <>
          <h3 className="text-[11px] text-white/45 mb-1">Established (priced in?)</h3>
          <ul className="space-y-2">
            {established.map((r) => (
              <BeneficiaryRow key={`${r.injuryPlayerId}:${r.beneficiaryId}`} row={r} onLegId={onLegId} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function BeneficiaryRow({
  row,
  onLegId,
}: {
  row: ReturnType<typeof buildInjuryBeneficiaryRows>[number];
  onLegId?: (legId: string) => void;
}) {
  const splitLine =
    row.split && !row.projected
      ? `MISSED ${row.split.without.label} mins ${row.split.without.mins.toFixed(1)} vs PLAYED ${row.split.with.label} ${row.split.with.mins.toFixed(1)}`
      : row.projected
        ? "projected, no games yet"
        : null;
  return (
    <li className="rounded-lg bg-white/[0.04] px-3 py-2 text-[11px]">
      <button
        type="button"
        className="w-full text-left"
        disabled={!row.legId || !onLegId}
        onClick={() => row.legId && onLegId?.(row.legId)}
      >
        <span className="font-medium text-white/90">
          {row.beneficiaryName}
        </span>{" "}
        <span className="text-emerald-400/85">+{row.risingStats.join("/")}</span>
        <span className="text-white/40"> · {row.freshness}</span>
        {row.bestLine ? (
          <span className="text-white/55">
            {" "}
            · {row.bestLine.market} {row.bestLine.line}+ @ {row.bestLine.bookie ?? "?"} $
            {row.bestLine.price?.toFixed(2)}
          </span>
        ) : null}
        {row.fair != null ? <span className="text-white/40"> fair ${row.fair.toFixed(2)}</span> : null}
      </button>
      {splitLine ? <p className="text-white/45 mt-1">{splitLine}</p> : null}
      {row.returnLosers?.length ? (
        <p className="text-red-400/70 mt-0.5">If {row.injuryPlayerName.split(" ").pop()} returns: {row.returnLosers.join(", ")} lose mins</p>
      ) : null}
    </li>
  );
}