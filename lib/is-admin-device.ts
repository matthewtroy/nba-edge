export const ADMIN_STORAGE_KEY = "nba-edge-admin";

/**
 * `?admin=1` turns admin mode on for this device, `?admin=0` turns it off.
 * Presentation only: anyone can set the flag, and the data is public JSON either way.
 */
export function readAdminDeviceFlag(search: string, storage: Storage): boolean {
  const flag = new URLSearchParams(search).get("admin");
  if (flag === "1") storage.setItem(ADMIN_STORAGE_KEY, "1");
  else if (flag === "0") storage.removeItem(ADMIN_STORAGE_KEY);
  return storage.getItem(ADMIN_STORAGE_KEY) === "1";
}

/** Read admin device flag from URL + localStorage (browser). Prefer {@link resolveIsAdmin} from `@lib/is-admin`. */
export function isAdminDevice(storage?: Storage): boolean {
  if (typeof window === "undefined") return false;
  try {
    const store = storage ?? window.localStorage;
    return readAdminDeviceFlag(window.location.search, store);
  } catch {
    return false;
  }
}