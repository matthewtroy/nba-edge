import { useCallback, useState } from "react";
import type { NotificationPrefs } from "@lib/types";
import { DEFAULT_NOTIFY_PREFS, NOTIFY_TYPES } from "@lib/notify-events";
import { getSupabaseBrowserClient, supabaseConfigured } from "../lib/supabase-browser";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

export function defaultNotificationPrefs(): NotificationPrefs {
  return {
    enabled: DEFAULT_NOTIFY_PREFS.enabled,
    types: { ...DEFAULT_NOTIFY_PREFS.types },
    quietHoursStart: DEFAULT_NOTIFY_PREFS.quietHoursStart,
    quietHoursEnd: DEFAULT_NOTIFY_PREFS.quietHoursEnd,
    timezone: DEFAULT_NOTIFY_PREFS.timezone,
  };
}

export function usePushNotifications(userId: string | undefined, prefs: NotificationPrefs) {
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const subscribe = useCallback(async () => {
    if (!userId || !supabaseConfigured()) return false;
    const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
    if (!vapid?.trim()) {
      setHint("Push is not configured on this build.");
      return false;
    }
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setHint("This browser does not support web push.");
      return false;
    }
    setBusy(true);
    try {
      let perm = Notification.permission;
      if (perm === "default") perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setHint("Allow notifications in browser settings to enable alerts.");
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid) as BufferSource,
      });
      const json = sub.toJSON();
      const sb = getSupabaseBrowserClient();
      if (!sb) return false;
      const { error } = await sb.from("push_subscriptions").upsert(
        {
          user_id: userId,
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
          prefs: { ...prefs, enabled: true },
        },
        { onConflict: "endpoint" }
      );
      if (error) {
        setHint(error.message);
        return false;
      }
      const ios =
        /iPhone|iPad|iPod/.test(navigator.userAgent) &&
        (navigator as Navigator & { standalone?: boolean }).standalone !== true;
      if (ios) {
        setHint("On iPhone: Share → Add to Home Screen, then open NBA Edge from the icon.");
      } else {
        setHint("Notifications enabled.");
      }
      return true;
    } finally {
      setBusy(false);
    }
  }, [userId, prefs]);

  const syncPrefs = useCallback(
    async (next: NotificationPrefs) => {
      if (!userId || !supabaseConfigured()) return;
      const sb = getSupabaseBrowserClient();
      if (!sb) return;
      const reg = await navigator.serviceWorker?.ready?.catch(() => null);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!sub) return;
      await sb
        .from("push_subscriptions")
        .update({ prefs: next })
        .eq("endpoint", sub.endpoint);
    },
    [userId]
  );

  return { subscribe, syncPrefs, busy, hint, types: NOTIFY_TYPES };
}