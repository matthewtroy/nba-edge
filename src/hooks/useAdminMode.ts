import { useEffect, useMemo, useState } from "react";
import { ADMIN_STORAGE_KEY, readAdminDeviceFlag } from "@lib/is-admin-device";
import { parseAdminEmailAllowlist, resolveIsAdmin } from "@lib/is-admin";

export { ADMIN_STORAGE_KEY };

/** @deprecated Import {@link readAdminDeviceFlag} from `@lib/is-admin-device`. */
export const readAdminMode = readAdminDeviceFlag;

export function useAdminMode(viewerEmail?: string | null): boolean {
  const adminEmails = useMemo(
    () => parseAdminEmailAllowlist(import.meta.env.VITE_ADMIN_EMAILS as string | undefined),
    []
  );

  const [admin, setAdmin] = useState(() => {
    try {
      return resolveIsAdmin({
        search: window.location.search,
        storage: window.localStorage,
        viewerEmail,
        adminEmails,
      });
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const sync = () => {
      try {
        setAdmin(
          resolveIsAdmin({
            search: window.location.search,
            storage: window.localStorage,
            viewerEmail,
            adminEmails,
          })
        );
      } catch {
        setAdmin(false);
      }
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("storage", sync);
    };
  }, [viewerEmail, adminEmails]);

  return admin;
}