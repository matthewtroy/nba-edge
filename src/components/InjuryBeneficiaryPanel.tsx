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

const MAX_BENEFICIARIES = 4;
const MAX_STAT_SEGMENTS = 3;

export function injuryHasBeneficiaryEvidence(props: Props): boolean {
  const state = computeBeneficiaryPanelState(props);
  return state.compactLines.length > 0;
}

export function InjuryBeneficiaryPanel(props: Props) {
  const state = computeBeneficiaryPanelState(props);
  if (!state.showPanel) return null;
  if (
    !state.compactLines.length &&
    !state.emptyLine &&
    !state.missing
  ) {
    return null;
  }

  const { injury, onLegId } = props;
  const muted = injury.status === "Out";

  return (
    <div className="mt-1.5" data-testid={`injury-beneficiary-${injury.playerId}`}>
      {state.compactLines.map((item) => (
        <CompactBeneficiaryLine
          key={item.key}
          line={item.line}
          legId={item.legId}
          riskLine={item.riskLine}
          muted={muted}
          onLegId={onLegId}
        />
      ))}
      {state.emptyLine ? (
        <p className="text-[11px] text-amber-300/80 mt-1" data-testid="beneficiary-warning">
          {state.emptyLine}
        </p>
      ) : null}
      {state.missing ? (
        <p className="text-[11px] text-amber-300/70 mt-1" data-testid="beneficiary-rotation-placeholder">
          {state.missing}
        </p>
      ) : null}
    </div>
  );
}

function computeBeneficiaryPanelState(props: Props) {
  const {
    injury,
    injuries,
    picks,
    logsByPlayer,
    teamPlayerIdsByTeam,
    namesByPlayer,
    positionByPlayer,
  } = props;
  const showPanel =
    injury.status === "Out" ||
    injury.status === "Doubtful" ||
    injury.status === "Questionable";
  if (!showPanel) {
    return { showPanel: false, compactLines: [] as CompactLine[], emptyLine: null, missing: null };
  }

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

  const compactLines = buildCompactLines({
    useEngine,
    engineRows,
    measured,
    picks,
  });

  const emptyLine =
    !compactLines.length ? redistribution?.emptyLine ?? null : null;
  const missing =
    compactLines.length || emptyLine ? null : genericMissing;

  return { showPanel: true, compactLines, emptyLine, missing };
}

type CompactLine = { key: string; line: string; legId?: string; riskLine?: string };

function buildCompactLines(input: {
  useEngine: boolean;
  engineRows: RedistributionBeneficiary[];
  measured: BeneficiaryRow[];
  picks: PickLeg[];
}): CompactLine[] {
  const out: CompactLine[] = [];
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
  return out.slice(0, MAX_BENEFICIARIES);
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

export function compactBeneficiaryOneLiner(
  playerName: string,
  lifts: { minutes: number; pts: number; reb: number; ast: number; usage: number },
  sampleTag: string
): string | null {
  if (countingLiftIsNegligible(lifts)) return null;
  const segments = compactLiftSegments(lifts);
  if (!segments.length) return null;
  const last = playerLastName(playerName);
  return `${last}: ${segments.join(", ")} ${sampleTag}`;
}

export function compactLiftSegments(
  lifts: { minutes: number; pts: number; reb: number; ast: number; usage: number }
): string[] {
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
  return all.slice(0, MAX_STAT_SEGMENTS);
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

function CompactBeneficiaryLine({
  line,
  legId,
  riskLine,
  muted,
  onLegId,
}: {
  line: string;
  legId?: string;
  riskLine?: string;
  muted?: boolean;
  onLegId?: (legId: string) => void;
}) {
  const color = muted ? "text-price-green/65" : "text-price-green";
  const inner = (
    <>
      <p
        className={`text-[11px] ${color} leading-snug break-words`}
        data-testid="beneficiary-line"
      >
        <span className="mr-1 select-none" aria-hidden>
          •
        </span>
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