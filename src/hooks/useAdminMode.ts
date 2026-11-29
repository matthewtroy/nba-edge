import { useState } from "react";
import {
  ADMIN_STORAGE_KEY,
  readAdminDeviceFlag,
} from "@lib/is-admin-device";

export { ADMIN_STORAGE_KEY };

/** @deprecated Import {@link readAdminDeviceFlag} from `@lib/is-admin-device`. */
export const readAdminMode = readAdminDeviceFlag;

export function useAdminMode(): boolean {
  const [admin] = useState(() => {
    try {
      return readAdminDeviceFlag(window.location.search, window.localStorage);
    } catch {
      return false;
    }
  });
  return admin;
}