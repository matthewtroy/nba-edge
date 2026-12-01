import type { PlayerGameLog } from "../types.js";
import {
  absentAvailabilityShareForBeneficiary,
  isNewAbsenceForBeneficiary,
} from "../absence-baked.js";

/** Playbook usage tags: baked when absent shared ≥50% of beneficiary's recent games. */
const PLAYBOOK_BAKED_SHARE = 0.5;

export function playbookAbsenceIsNewForBeneficiary(
  absentLogs: PlayerGameLog[],
  beneficiaryLogs: PlayerGameLog[],
  window = 10
): boolean {
  const share = absentAvailabilityShareForBeneficiary(
    absentLogs,
    beneficiaryLogs,
    window
  );
  if (share + 1e-9 >= PLAYBOOK_BAKED_SHARE) return false;
  return isNewAbsenceForBeneficiary(absentLogs, beneficiaryLogs, PLAYBOOK_BAKED_SHARE, window);
}