import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { logsForModelRates } from "../baseline.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { detectPlaybookSituations } from "./detect.js";
import { playbookGuardrailOk, playbookPriceOk } from "./guardrails.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";
import { playbookPlayFromLeg } from "./apply.js";
import type { PeckingBuildContext } from "../pecking-order.js";

export type PlaybookSituationAudit = {
  play: PlaybookPlayId;
  headline: string;
  beneficiaries: number;
  tagged: number;
  reason?: string;
};

export type PlaybookDetectionAuditRow = {
  slateDate: string;
  playerId: string;
  playerName: string;
  status: string;
  seasonMin: number;
  situations: PlaybookSituationAudit[];
};

function seasonMinutes(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  return played.reduce((s, g) => s + g.minutes, 0) / played.length;
}

function whyNoTag(input: {
  situation: PlaybookSituation;
  picks: PickLeg[];
  injuries: InjuryEntry[];
  slate: SlateGame[];
  pecking: PeckingBuildContext;
}): string {
  const legs = input.picks.filter((p) => input.situation.beneficiaryPlayerIds.includes(p.playerId));
  if (!legs.length) return "no pick pool for beneficiaries";
  const blockers: string[] = [];
  for (const leg of legs.slice(0, 4)) {
    const guard = playbookGuardrailOk({
      leg,
      injuries: input.injuries,
      slate: input.slate,
      pecking: input.pecking,
      playRelievesPecking:
        input.situation.play === "P1" ||
        input.situation.play === "P2" ||
        input.situation.play === "P3",
    });
    if (!guard.ok) {
      blockers.push(`${leg.playerName}:${guard.why ?? "guard"}`);
      continue;
    }
    if (input.situation.play !== "P5" && !playbookPriceOk(leg)) {
      blockers.push(`${leg.playerName}:price/EV`);
    }
  }
  if (blockers.length) return blockers.slice(0, 2).join("; ");
  return "market mismatch on beneficiaries";
}

export function auditPlaybookDetectionForSlate(input: {
  slateDate: string;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
}): PlaybookDetectionAuditRow[] {
  const situations = detectPlaybookSituations(input);
  const pecking: PeckingBuildContext = {
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  };
  const rows: PlaybookDetectionAuditRow[] = [];

  for (const inj of input.injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const seasonMin = seasonMinutes(logs);
    if (seasonMin < 20) continue;

    const forInj = situations.filter((s) => s.causePlayerIds.includes(inj.playerId));
    if (!forInj.length) {
      rows.push({
        slateDate: input.slateDate,
        playerId: inj.playerId,
        playerName: inj.playerName,
        status: inj.status,
        seasonMin: Math.round(seasonMin * 10) / 10,
        situations: [
          {
            play: "P1",
            headline: "—",
            beneficiaries: 0,
            tagged: 0,
            reason: "no situation detected (thresholds not met)",
          },
        ],
      });
      continue;
    }

    const situationAudits: PlaybookSituationAudit[] = forInj.map((s) => {
      const ben = s.beneficiaryPlayerIds.length;
      const tagged = input.picks.filter(
        (p) =>
          s.beneficiaryPlayerIds.includes(p.playerId) &&
          playbookPlayFromLeg(p) === s.play
      ).length;
      return {
        play: s.play,
        headline: s.headline,
        beneficiaries: ben,
        tagged,
        reason: tagged > 0 ? undefined : whyNoTag({ situation: s, ...input, pecking }),
      };
    });

    rows.push({
      slateDate: input.slateDate,
      playerId: inj.playerId,
      playerName: inj.playerName,
      status: inj.status,
      seasonMin: Math.round(seasonMin * 10) / 10,
      situations: situationAudits,
    });
  }

  return rows;
}