/** Web push event types for NBA Edge notifier. */
export const NOTIFY_TYPES = {
  /** Injury status worsening on upcoming slate (Out/Doubtful/Questionable moves). */
  INJURY_WORSEN: "1",
  /** New player on injury report for upcoming game. */
  INJURY_NEW: "2",
  /** Official card published / republished. */
  OFFICIAL_CARD: "3",
  /** Injury move since official card lock (dedupe players with type 3). */
  INJURY_SINCE_CARD: "4",
  /** Evening primary publish / main card ready. */
  EVENING_PUBLISH: "5",
  /** Quiet-hours digest wrapper (5b). */
  QUIET_DIGEST: "5b",
  /** Admin-only: injury JSON stale with game within 24h. */
  STALE_INJURY_ADMIN: "6",
  /** Admin-only: early scout value (playbook tag + price edge). */
  SCOUT_EARLY_VALUE: "7",
} as const;

export type NotifyTypeId = (typeof NOTIFY_TYPES)[keyof typeof NOTIFY_TYPES];

export const DEFAULT_NOTIFY_PREFS = {
  enabled: true,
  types: {
    [NOTIFY_TYPES.INJURY_WORSEN]: true,
    [NOTIFY_TYPES.INJURY_NEW]: true,
    [NOTIFY_TYPES.OFFICIAL_CARD]: true,
    [NOTIFY_TYPES.INJURY_SINCE_CARD]: true,
    [NOTIFY_TYPES.EVENING_PUBLISH]: true,
    [NOTIFY_TYPES.QUIET_DIGEST]: true,
    [NOTIFY_TYPES.STALE_INJURY_ADMIN]: false,
    [NOTIFY_TYPES.SCOUT_EARLY_VALUE]: true,
  },
  quietHoursStart: "23:00",
  quietHoursEnd: "07:00",
  timezone: "Australia/Sydney",
} as const;

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  prefs: Record<string, unknown>;
}

export interface NotifyStateFile {
  version: 1;
  /** userId → typeId → iso sent */
  lastSent: Record<string, Partial<Record<string, string>>>;
  /** Pending digest lines per user when quiet hours active */
  quietDigest: Record<string, string[]>;
  updatedAt: string;
}

export function emptyNotifyState(now: Date): NotifyStateFile {
  return { version: 1, lastSent: {}, quietDigest: {}, updatedAt: now.toISOString() };
}