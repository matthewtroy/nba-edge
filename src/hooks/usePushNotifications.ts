import { useCallback, useEffect, useState } from "react";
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

export type PushAlertStatus =
  | "not_signed_in"
  | "missing_vapid"
  | "unsupported"
  | "iphone_add_to_home"
  | "permission_denied"
  | "subscribed"
  | "not_subscribed";

export function defaultNotificationPrefs(): NotificationPrefs {
  return {
    enabled: DEFAULT_NOTIFY_PREFS.enabled,
    quietHoursEnabled: DEFAULT_NOTIFY_PREFS.quietHoursEnabled,
    types: { ...DEFAULT_NOTIFY_PREFS.types },
    quietHoursStart: DEFAULT_NOTIFY_PREFS.quietHoursStart,
    quietHoursEnd: DEFAULT_NOTIFY_PREFS.quietHoursEnd,
    timezone: DEFAULT_NOTIFY_PREFS.timezone,
  };
}

function detectIosHomeScreen(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) &&
    (navigator as Navigator & { standalone?: boolean }).standalone !== true
  );
}

export function usePushNotifications(userId: string | undefined, prefs: NotificationPrefs) {
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [status, setStatus] = useState<PushAlertStatus>("not_signed_in");

  useEffect(() => {
    if (!userId) {
      setStatus("not_signed_in");
      return;
    }
    const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
    if (!vapid?.trim()) {
      setStatus("missing_vapid");
      return;
    }
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setStatus("unsupported");
      return;
    }
    if (detectIosHomeScreen()) {
      setStatus("iphone_add_to_home");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("permission_denied");
      return;
    }
    void navigator.serviceWorker?.ready
      ?.then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setStatus(sub ? "subscribed" : "not_subscribed"))
      .catch(() => setStatus("not_subscribed"));
  }, [userId]);

  const subscribe = useCallback(async () => {
    if (!userId || !supabaseConfigured()) return false;
    const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
    if (!vapid?.trim()) {
      setHint("Push is not configured on this build.");
      setStatus("missing_vapid");
      return false;
    }
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setHint("This browser does not support web push.");
      setStatus("unsupported");
      return false;
    }
    setBusy(true);
    try {
      let perm = Notification.permission;
      if (perm === "default") perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setHint("Allow notifications in browser settings to enable alerts.");
        setStatus("permission_denied");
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
      setStatus(detectIosHomeScreen() ? "iphone_add_to_home" : "subscribed");
      if (detectIosHomeScreen()) {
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

  return { subscribe, syncPrefs, busy, hint, status, types: NOTIFY_TYPES };
}

export const PUSH_STATUS_LABELS: Record<PushAlertStatus, string> = {
  not_signed_in: "Sign in to enable phone alerts.",
  missing_vapid: "Push is not configured on this build (missing VAPID public key).",
  unsupported: "This browser does not support web push.",
  iphone_add_to_home: "iPhone: add NBA Edge to your Home Screen for push alerts.",
  permission_denied: "Notifications blocked — allow them in browser settings.",
  subscribed: "Push alerts are active on this device.",
  not_subscribed: "Tap below to subscribe this device.",
};