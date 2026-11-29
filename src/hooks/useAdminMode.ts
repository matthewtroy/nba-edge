import { useEffect, useState } from "react";
import {
  ADMIN_STORAGE_KEY,
  readAdminDeviceFlag,
} from "@lib/is-admin-device";

export { ADMIN_STORAGE_KEY };

/** @deprecated Import {@link readAdminDeviceFlag} from `@lib/is-admin-device`. */
export const readAdminMode = readAdminDeviceFlag;

export function useAdminMode(): boolean {
  const [admin, setAdmin] = useState(() => {
    try {
      return readAdminDeviceFlag(window.location.search, window.localStorage);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const sync = () => {
      try {
        setAdmin(readAdminDeviceFlag(window.location.search, window.localStorage));
      } catch {
        setAdmin(false);
      }
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  return admin;
}