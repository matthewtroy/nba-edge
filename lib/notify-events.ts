/** Web push event types for NBA Edge notifier. */
export const NOTIFY_TYPES = {
  /** Rotation injury downgrade with measured beneficiaries. */
  INJURY_DOWNGRADE: "1",
  /** New strong angle leg first priced (Main Play lift gate). */
  NEW_STRONG_ANGLE: "2",
  /** Official card published. */
  OFFICIAL_CARD: "3",
  /** Late news vs a published card leg. */
  CARD_ALERT: "4",
  /** Quiet-hours digest (batched; not a primary toggle). */
  QUIET_DIGEST: "5b",
  /** Admin-only: injury JSON stale with game within 24h. */
  STALE_INJURY_ADMIN: "6",
  /** Admin-only: early scout value. */
  SCOUT_EARLY_VALUE: "7",
} as const;

export type NotifyTypeId = (typeof NOTIFY_TYPES)[keyof typeof NOTIFY_TYPES];

export const DEFAULT_NOTIFY_PREFS = {
  enabled: true,
  quietHoursEnabled: false,
  types: {
    [NOTIFY_TYPES.INJURY_DOWNGRADE]: true,
    [NOTIFY_TYPES.NEW_STRONG_ANGLE]: true,
    [NOTIFY_TYPES.OFFICIAL_CARD]: true,
    [NOTIFY_TYPES.CARD_ALERT]: true,
    [NOTIFY_TYPES.QUIET_DIGEST]: true,
    [NOTIFY_TYPES.STALE_INJURY_ADMIN]: false,
    [NOTIFY_TYPES.SCOUT_EARLY_VALUE]: false,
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
  version: 2;
  /** userId → dedupKey → iso sent */
  lastSent: Record<string, Record<string, string>>;
  /** Pending digest lines per user when quiet hours active */
  quietDigest: Record<string, string[]>;
  /** Last seen injury status per player (pipeline dedup + downgrade detection). */
  injuryStatusByPlayer: Record<string, string>;
  /** Angle legs already notified (first price). */
  seenAngleLegIds: string[];
  updatedAt: string;
}

export function emptyNotifyState(now: Date): NotifyStateFile {
  return {
    version: 2,
    lastSent: {},
    quietDigest: {},
    injuryStatusByPlayer: {},
    seenAngleLegIds: [],
    updatedAt: now.toISOString(),
  };
}

/** Migrate v1 state (per-type run buckets) to v2 dedup keys. */
export function migrateNotifyState(raw: unknown, now: Date): NotifyStateFile {
  if (raw && typeof raw === "object" && (raw as NotifyStateFile).version === 2) {
    const s = raw as NotifyStateFile;
    return {
      ...emptyNotifyState(now),
      ...s,
      lastSent: s.lastSent ?? {},
      quietDigest: s.quietDigest ?? {},
      injuryStatusByPlayer: s.injuryStatusByPlayer ?? {},
      seenAngleLegIds: s.seenAngleLegIds ?? [],
    };
  }
  if (raw && typeof raw === "object" && (raw as { version?: number }).version === 1) {
    return {
      ...emptyNotifyState(now),
      quietDigest: (raw as NotifyStateFile).quietDigest ?? {},
    };
  }
  return emptyNotifyState(now);
}