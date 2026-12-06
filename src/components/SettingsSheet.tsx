import type { AppSettings, NotificationPrefs } from "@lib/types";
import { FEED_BOOKIES } from "@lib/card-bookie";
import { bookieShortDisplayName } from "@lib/bookie-display";
import { NOTIFY_TYPES } from "@lib/notify-events";
import {
  defaultNotificationPrefs,
  PUSH_STATUS_LABELS,
  usePushNotifications,
} from "../hooks/usePushNotifications";
import { createPortal } from "react-dom";
import { OVERLAY_Z } from "@lib/overlay-z-index";

interface Props {
  open: boolean;
  settings: AppSettings;
  onChange: (s: AppSettings) => void;
  onClose: () => void;
  userId?: string;
}

const TYPE_LABELS: Record<string, string> = {
  [NOTIFY_TYPES.INJURY_DOWNGRADE]: "Injury downgrades (rotation + beneficiaries)",
  [NOTIFY_TYPES.NEW_STRONG_ANGLE]: "New strong angle legs priced",
  [NOTIFY_TYPES.CARD_ALERT]: "Card leg alerts (late news)",
  [NOTIFY_TYPES.OFFICIAL_CARD]: "Official card published",
};

const QUIET_SLOTS = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = (i % 4) * 15;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
});

export function SettingsSheet({ open, settings, onChange, onClose, userId }: Props) {
  const prefs = settings.notifications ?? defaultNotificationPrefs();
  const push = usePushNotifications(userId, prefs);

  if (!open) return null;

  const setPrefs = (patch: Partial<NotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    onChange({ ...settings, notifications: next });
    void push.syncPrefs(next);
  };

  if (typeof document === "undefined") return null;

  const statusLine = PUSH_STATUS_LABELS[push.status];

  return createPortal(
    <div
      className="fixed inset-0 bg-black/60 flex justify-end pointer-events-auto"
      style={{ zIndex: OVERLAY_Z.sheet }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-phone bg-card h-full p-4 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold mb-4">Settings</h2>

        <h3 className="text-sm font-medium text-white/90 mb-2">Notifications</h3>
        <p
          className={`text-xs mb-3 ${
            push.status === "subscribed" ? "text-emerald-400/90" : "text-amber-300/90"
          }`}
        >
          {statusLine}
        </p>
        <button
          type="button"
          className="w-full mb-3 py-2.5 rounded-lg bg-accent-high/25 text-sm font-medium"
          disabled={push.busy || !userId}
          onClick={() => void push.subscribe().then((ok) => ok && setPrefs({ enabled: true }))}
        >
          {prefs.enabled && push.status === "subscribed"
            ? "Notifications on — tap to refresh device"
            : "Enable notifications"}
        </button>
        {push.hint ? <p className="text-xs text-white/50 mb-4">{push.hint}</p> : null}

        <label className="flex items-center gap-2 mb-3">
          <input
            type="checkbox"
            checked={prefs.enabled}
            onChange={(e) => setPrefs({ enabled: e.target.checked })}
          />
          Send push alerts
        </label>

        {Object.entries(TYPE_LABELS).map(([id, label]) => (
          <label key={id} className="flex items-center gap-2 mb-2 text-sm">
            <input
              type="checkbox"
              checked={prefs.types[id] !== false}
              onChange={(e) =>
                setPrefs({ types: { ...prefs.types, [id]: e.target.checked } })
              }
            />
            {label}
          </label>
        ))}

        <label className="flex items-center gap-2 mb-2 mt-4 text-sm">
          <input
            type="checkbox"
            checked={prefs.quietHoursEnabled === true}
            onChange={(e) => setPrefs({ quietHoursEnabled: e.target.checked })}
          />
          Quiet hours (off by default)
        </label>
        <p className="text-xs text-white/50 mb-2">Window (15-minute steps, Sydney)</p>
        <div className="flex gap-2 mb-6">
          <select
            value={prefs.quietHoursStart}
            disabled={prefs.quietHoursEnabled !== true}
            className="flex-1 bg-surface border border-white/10 rounded-lg px-2 py-2 text-sm disabled:opacity-40"
            onChange={(e) => setPrefs({ quietHoursStart: e.target.value })}
          >
            {QUIET_SLOTS.map((s) => (
              <option key={`s-${s}`} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={prefs.quietHoursEnd}
            disabled={prefs.quietHoursEnabled !== true}
            className="flex-1 bg-surface border border-white/10 rounded-lg px-2 py-2 text-sm disabled:opacity-40"
            onChange={(e) => setPrefs({ quietHoursEnd: e.target.value })}
          >
            {QUIET_SLOTS.map((s) => (
              <option key={`e-${s}`} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <label className="block text-sm mb-2">My bookie</label>
        <select
          value={settings.myBookie}
          onChange={(e) => onChange({ ...settings, myBookie: e.target.value })}
          className="w-full mb-4 bg-surface border border-white/10 rounded-lg px-3 py-2"
        >
          {FEED_BOOKIES.map((b) => (
            <option key={b} value={b}>
              {bookieShortDisplayName(b)}
            </option>
          ))}
        </select>
        <p className="text-xs text-white/50 mb-4">
          AU feed bookies only. Odds fill from the API when available.
        </p>
        <label className="block text-sm mb-2">Target profit ($)</label>
        <input
          type="number"
          value={settings.targetProfit}
          onChange={(e) =>
            onChange({ ...settings, targetProfit: Number(e.target.value) || 300 })
          }
          className="w-full mb-4 bg-surface border border-white/10 rounded-lg px-3 py-2"
        />
        <label className="block text-sm mb-2">Minimum edge (e.g. 0.08 = 8%)</label>
        <input
          type="number"
          step="0.01"
          value={settings.minEdge}
          onChange={(e) =>
            onChange({ ...settings, minEdge: Number(e.target.value) || 0.08 })
          }
          className="w-full mb-4 bg-surface border border-white/10 rounded-lg px-3 py-2"
        />
        <label className="flex items-center gap-2 mb-3">
          <input
            type="checkbox"
            checked={settings.showQ1Bets}
            onChange={(e) => onChange({ ...settings, showQ1Bets: e.target.checked })}
          />
          Show Q1 bets
        </label>
        <label className="flex items-center gap-2 mb-6">
          <input
            type="checkbox"
            checked={settings.showLongshots}
            onChange={(e) => onChange({ ...settings, showLongshots: e.target.checked })}
          />
          Show longshots
        </label>
        <button type="button" className="w-full py-2 bg-accent-high/20 rounded-lg" onClick={onClose}>
          Done
        </button>
      </div>
    </div>,
    document.body
  );
}