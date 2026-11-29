/** User-facing official card publish time (Australia/Sydney). */
export const OFFICIAL_PUBLISH_SYDNEY_LABEL = "9:50pm";

export const OFFICIAL_PUBLISH_SYDNEY = { hour: 21, minute: 50 } as const;
export const OFFICIAL_INJURY_SNAPSHOT_SYDNEY = { hour: 21, minute: 45 } as const;
export const MISSED_PUBLISH_GUARD_SYDNEY = { hour: 23, minute: 59 } as const;

/** Evening backup publish attempts (Sydney local). */
export const EVENING_BACKUP_PUBLISH_SYDNEY: { hour: number; minute: number }[] = [
  { hour: 21, minute: 52 },
  { hour: 22, minute: 5 },
  { hour: 22, minute: 20 },
  { hour: 22, minute: 40 },
];