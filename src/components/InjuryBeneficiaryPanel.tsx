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
  usageRedistributionForInjury,
  type RedistributionBeneficiary,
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

const MAX_BENEFICIARIES_OUT_DOUBT = 4;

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
  const engineRows = redistribution?.beneficiaries ?? [];
  const useEngine = engineRows.length > 0;
  const logs = logsForModelRates(logsByPlayer.get(injury.playerId) ?? []);
  const seasonMin = logs.reduce((sum, game) => sum + game.minutes, 0) / Math.max(1, logs.length);
  const genericMissing = missingBeneficiaryReason(injury, seasonMin);
  const measuredCompactEligible = measured.filter((row) => compactFromMeasuredRow(row));
  const emptyLine =
    !useEngine && measuredCompactEligible.length === 0
      ? redistribution?.emptyLine ?? null
      : null;
  const missing = emptyLine ? null : genericMissing;
  const showPanel =
    injury.status === "Out" ||
    injury.status === "Doubtful" ||
    injury.status === "Questionable";
  if (!showPanel) return null;

  const outOrDoubt = injury.status === "Out" || injury.status === "Doubtful";
  const compactLines = outOrDoubt
    ? buildCompactLines({
        useEngine,
        engineRows,
        measured,
        picks,
      })
    : [];
  const verboseMeasured = !outOrDoubt ? plainMeasuredRowsVerbose(measured) : [];

  const hasVerboseBody =
    !outOrDoubt && (useEngine || verboseMeasured.length > 0);
  if (!compactLines.length && !hasVerboseBody && !emptyLine && !missing) return null;

  return (
    <div className="mt-1.5" data-testid={`injury-beneficiary-${injury.playerId}`}>
      {outOrDoubt
        ? compactLines.map((item) => (
            <CompactBeneficiaryLine
              key={item.key}
              line={item.line}
              legId={item.legId}
              riskLine={item.riskLine}
              onLegId={onLegId}
            />
          ))
        : useEngine
          ? engineRows.map((row) => (
              <VerboseBeneficiaryLine
                key={`${injury.playerId}:${row.playerId}`}
                name={row.playerName}
                line={row.line}
                legId={legIdFor(row.playerId, measured, picks)}
                onLegId={onLegId}
              />
            ))
          : verboseMeasured.map(({ row, line }) => (
              <VerboseBeneficiaryLine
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

function buildCompactLines(input: {
  useEngine: boolean;
  engineRows: RedistributionBeneficiary[];
  measured: BeneficiaryRow[];
  picks: PickLeg[];
}): { key: string; line: string; legId?: string; riskLine?: string }[] {
  const out: { key: string; line: string; legId?: string; riskLine?: string }[] = [];
  if (input.useEngine) {
    for (const row of input.engineRows) {
      const lifts = {
        minutes: row.minutesLift,
        pts: row.ptsLift,
        reb: row.rebLift,
        ast: row.astLift,
        usage: row.usageLift,
      };
      const line = compactBeneficiaryOneLiner(row.playerName, lifts, engineSampleTag(row));
      if (!line) continue;
      out.push({
        key: row.playerId,
        line,
        legId: legIdFor(row.playerId, input.measured, input.picks),
      });
    }
  } else {
    for (const row of input.measured) {
      const parsed = compactFromMeasuredRow(row);
      if (!parsed) continue;
      out.push({
        key: row.beneficiaryId,
        line: parsed.line,
        legId: row.legId,
        riskLine: row.riskLine,
      });
    }
  }
  return out.slice(0, MAX_BENEFICIARIES_OUT_DOUBT);
}

function engineSampleTag(row: RedistributionBeneficiary): string {
  if (row.sampleGames <= 0 || row.sampleWeight <= 0) return "(projected)";
  return gamesTag(row.sampleGames);
}

function gamesTag(games: number): string {
  return games === 1 ? "(1 game)" : `(${games} games)`;
}

function measuredSampleTag(row: BeneficiaryRow): string {
  if (row.projected) return "(projected)";
  const n = row.split?.without.played ?? 0;
  if (n <= 0) return "(projected)";
  return gamesTag(n);
}

function compactFromMeasuredRow(row: BeneficiaryRow): { line: string } | null {
  const split = row.split;
  if (!split || !split.without.played || !split.with.played) return null;
  const lifts = {
    minutes: split.without.mins - split.with.mins,
    pts: split.without.pts - split.with.pts,
    reb: split.without.reb - split.with.reb,
    ast: split.without.ast - split.with.ast,
    usage: 0,
  };
  const line = compactBeneficiaryOneLiner(row.beneficiaryName, lifts, measuredSampleTag(row));
  return line ? { line } : null;
}

function compactBeneficiaryOneLiner(
  playerName: string,
  lifts: { minutes: number; pts: number; reb: number; ast: number; usage: number },
  sampleTag: string
): string | null {
  if (countingLiftIsNegligible(lifts)) return null;
  const segments = compactLiftSegments(lifts);
  if (!segments.shown.length) return null;
  const last = playerLastName(playerName);
  const ell = segments.truncated ? "…" : "";
  return `${last}: ${segments.shown.join(", ")}${ell} ${sampleTag}`;
}

function compactLiftSegments(
  lifts: { minutes: number; pts: number; reb: number; ast: number; usage: number }
): { shown: string[]; truncated: boolean } {
  const all: string[] = [];
  if (lifts.minutes >= 1.5) all.push(`+${Math.round(lifts.minutes)} min`);
  if (lifts.pts >= 1) all.push(`+${Math.round(lifts.pts)} pts`);
  if (lifts.reb >= 1) {
    const v = Math.round(lifts.reb * 10) / 10;
    all.push(`+${formatCompactStat(v)} reb`);
  }
  if (lifts.ast >= 1) {
    const v = Math.round(lifts.ast * 10) / 10;
    all.push(`+${formatCompactStat(v)} ast`);
  }
  const mentionedPts = all.some((seg) => seg.endsWith("pts"));
  if (!mentionedPts && lifts.usage >= 1.2) {
    all.push(`+${Math.round(lifts.usage)} shots`);
  }
  const maxStats = 3;
  return { shown: all.slice(0, maxStats), truncated: all.length > maxStats };
}

function formatCompactStat(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function legIdFor(
  playerId: string,
  measured: BeneficiaryRow[],
  picks: PickLeg[]
): string | undefined {
  return measured.find((row) => row.beneficiaryId === playerId)?.legId ?? picks.find((pick) => pick.playerId === playerId)?.id;
}

function plainMeasuredRowsVerbose(rows: BeneficiaryRow[]): { row: BeneficiaryRow; line: string }[] {
  const out: { row: BeneficiaryRow; line: string }[] = [];
  for (const row of rows) {
    const split = row.split;
    if (!split || !split.without.played || !split.with.played) {
      if (!row.risingStats.length) continue;
      const name = playerLastName(row.beneficiaryName);
      const absent = playerLastName(row.injuryPlayerName);
      const stats = row.risingStats.join(" and ");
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
    const parts: string[] = [];
    if (lifts.minutes >= 1.5) parts.push(`${Math.round(lifts.minutes)} more minutes`);
    if (lifts.pts >= 1) parts.push(`${Math.round(lifts.pts)} more points`);
    if (lifts.reb >= 1) parts.push(`${formatCompactStat(Math.round(lifts.reb * 10) / 10)} more rebounds`);
    if (lifts.ast >= 1) parts.push(`${formatCompactStat(Math.round(lifts.ast * 10) / 10)} more assists`);
    if (!parts.length) continue;
    const name = playerLastName(row.beneficiaryName);
    const absent = playerLastName(row.injuryPlayerName);
    const games = split.without.played === 1 ? "1 game" : `${split.without.played} games`;
    out.push({
      row,
      line: `${name} is about ${parts.join(" and ")} up, over ${games} without ${absent}.`,
    });
  }
  return out;
}

function CompactBeneficiaryLine({
  line,
  legId,
  riskLine,
  onLegId,
}: {
  line: string;
  legId?: string;
  riskLine?: string;
  onLegId?: (legId: string) => void;
}) {
  const inner = (
  <>
      <p className="text-[11px] text-price-green leading-snug" data-testid="beneficiary-line">
        {line}
      </p>
      {riskLine ? (
        <p className="text-red-400/70 mt-0.5 text-[11px]" data-testid="beneficiary-risk">
          Risks: {riskLine}
        </p>
      ) : null}
  </>
  );
  if (!legId || !onLegId) {
    return <div className="mb-0.5">{inner}</div>;
  }
  return (
    <button type="button" className="w-full text-left mb-0.5" onClick={() => onLegId(legId)}>
      {inner}
    </button>
  );
}

function VerboseBeneficiaryLine({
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