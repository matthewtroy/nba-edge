import { readAdminDeviceFlag } from "./is-admin-device.js";

export function parseAdminEmailAllowlist(raw: string | undefined | null): ReadonlySet<string> {
  const set = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const e = part.trim().toLowerCase();
    if (e) set.add(e);
  }
  return set;
}

export function viewerEmailIsAdmin(
  email: string | null | undefined,
  allowlist: ReadonlySet<string>
): boolean {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) return false;
  return allowlist.has(normalized);
}

/**
 * Single app-wide admin gate: device `?admin=1` localStorage flag OR signed-in allowlisted email.
 * Matthew's account is admin when his email is in `VITE_ADMIN_EMAILS` (see `.env.example`).
 */
export function resolveIsAdmin(opts: {
  search: string;
  storage: Storage;
  viewerEmail?: string | null;
  adminEmails?: ReadonlySet<string>;
}): boolean {
  if (readAdminDeviceFlag(opts.search, opts.storage)) return true;
  return viewerEmailIsAdmin(opts.viewerEmail, opts.adminEmails ?? new Set());
}