import type { InjuryEntry, PickLeg } from "@lib/types";
import {
  buildBeneficiaryRowsForInjury,
  missingBeneficiaryReason,
  type BeneficiaryRow,
} from "@lib/injury-beneficiary-board";
import type { PlayerGameLog } from "@lib/types";
import { logsForModelRates } from "@lib/baseline";
import { playerLastName } from "@lib/player-last-name";
import {
  countingLiftIsNegligible,
  plainCountingLiftLine,
  usageRedistributionForInjury,
} from "@lib/absence-angle-engine";

type Props = {
  injury: InjuryEntry;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamPlayerIdsByTeam: Map<string, string[]>;
  namesByPlayer?: Map<string, string>;
  positionByPlayer?: Map<string, string>;
  onLegId?: (legId: string) => void;
};

export function InjuryBeneficiaryPanel({
  injury,
  injuries,
  picks,
  logsByPlayer,
  teamPlayerIdsByTeam,
  namesByPlayer,
  positionByPlayer,
  onLegId,
}: Props) {
  const teamIds = teamPlayerIdsByTeam.get(injury.teamId) ?? [];
  const nameByPlayer = new Map(namesByPlayer);
  for (const pick of picks) {
    if (!nameByPlayer.has(pick.playerId)) nameByPlayer.set(pick.playerId, pick.playerName);
  }
  for (const row of injuries) {
    if (!nameByPlayer.has(row.playerId)) nameByPlayer.set(row.playerId, row.playerName);
  }
  const redistribution = usageRedistributionForInjury(injury, {
    injuries,
    logsByPlayer,
    teamPlayerIds: teamIds,
    nameByPlayer,
    positionByPlayer,
  });
  const measured = buildBeneficiaryRowsForInjury(injury, {
    injuries,
    picks,
    logsByPlayer,
    teamPlayerIdsByTeam,
  });
  const measuredLines = plainMeasuredRows(measured);
  const engineRows = redistribution?.beneficiaries ?? [];
  const useEngine = engineRows.length > 0;
  const logs = logsForModelRates(logsByPlayer.get(injury.playerId) ?? []);
  const seasonMin = logs.reduce((sum, game) => sum + game.minutes, 0) / Math.max(1, logs.length);
  const genericMissing = missingBeneficiaryReason(injury, seasonMin);
  const emptyLine = !useEngine && measuredLines.length === 0 ? redistribution?.emptyLine ?? null : null;
  const missing = emptyLine ? null : genericMissing;
  const showPanel =
    injury.status === "Out" ||
    injury.status === "Doubtful" ||
    injury.status === "Questionable";
  if (!showPanel) return null;
  if (!useEngine && !measuredLines.length && !emptyLine && !missing) return null;

  return (
    <div className="mt-1.5" data-testid={`injury-beneficiary-${injury.playerId}`}>
      {useEngine
        ? engineRows.map((row) => (
            <BeneficiaryLine
              key={`${injury.playerId}:${row.playerId}`}
              name={row.playerName}
              line={row.line}
              legId={legIdFor(row.playerId, measured, picks)}
              onLegId={onLegId}
            />
          ))
        : measuredLines.map(({ row, line }) => (
            <BeneficiaryLine
              key={`${row.injuryPlayerId}:${row.beneficiaryId}`}
              name={row.beneficiaryName}
              line={line}
              legId={row.legId}
              riskLine={row.riskLine}
              onLegId={onLegId}
            />
          ))}
      {emptyLine ? (
        <p className="text-[11px] text-amber-300/80 mt-1" data-testid="beneficiary-warning">
          {emptyLine}
        </p>
      ) : null}
      {missing ? <p className="text-[11px] text-amber-300/70 mt-1">{missing}</p> : null}
    </div>
  );
}

function legIdFor(
  playerId: string,
  measured: BeneficiaryRow[],
  picks: PickLeg[]
): string | undefined {
  return measured.find((row) => row.beneficiaryId === playerId)?.legId ?? picks.find((pick) => pick.playerId === playerId)?.id;
}

function prettyStat(stat: string): string {
  if (stat === "pts") return "points";
  if (stat === "reb") return "rebounds";
  if (stat === "ast") return "assists";
  if (stat === "3pm" || stat === "threes") return "threes";
  return stat;
}

function plainMeasuredRows(rows: BeneficiaryRow[]): { row: BeneficiaryRow; line: string }[] {
  const out: { row: BeneficiaryRow; line: string }[] = [];
  for (const row of rows) {
    const split = row.split;
    if (!split || !split.without.played || !split.with.played) {
      if (!row.risingStats.length) continue;
      const name = playerLastName(row.beneficiaryName);
      const absent = playerLastName(row.injuryPlayerName);
      const stats = row.risingStats.map(prettyStat).join(" and ");
      out.push({
        row,
        line: `${name} is the one to watch for ${stats} while ${absent} is out. Not enough games to measure it yet.`,
      });
      continue;
    }
    const lifts = {
      minutes: split.without.mins - split.with.mins,
      pts: split.without.pts - split.with.pts,
      reb: split.without.reb - split.with.reb,
      ast: split.without.ast - split.with.ast,
      usage: 0,
    };
    if (countingLiftIsNegligible(lifts)) continue;
    const line = plainCountingLiftLine({
      beneficiaryName: row.beneficiaryName,
      absentName: row.injuryPlayerName,
      minutes: lifts.minutes,
      pts: lifts.pts,
      reb: lifts.reb,
      ast: lifts.ast,
      games: split.without.played,
    });
    if (!line) continue;
    out.push({ row, line });
  }
  return out;
}

function BeneficiaryLine({
  name,
  line,
  legId,
  riskLine,
  onLegId,
}: {
  name: string;
  line: string;
  legId?: string;
  riskLine?: string;
  onLegId?: (legId: string) => void;
}) {
  return (
    <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-[11px] mb-1">
      <button
        type="button"
        className="w-full text-left"
        disabled={!legId || !onLegId}
        onClick={() => legId && onLegId?.(legId)}
      >
        <span className="font-medium text-white/90">{name}</span>
      </button>
      <p className="text-white/70 mt-0.5" data-testid="beneficiary-line">
        {line}
      </p>
      {riskLine ? (
        <p className="text-red-400/70 mt-0.5" data-testid="beneficiary-risk">
          Risks: {riskLine}
        </p>
      ) : null}
    </div>
  );
}
