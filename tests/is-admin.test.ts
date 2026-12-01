import { describe, expect, it } from "vitest";
import { readAdminDeviceFlag, ADMIN_STORAGE_KEY } from "@lib/is-admin-device";
import {
  parseAdminEmailAllowlist,
  resolveIsAdmin,
  viewerEmailIsAdmin,
} from "@lib/is-admin";

function fakeStorage() {
  const storage = new Map<string, string>();
  return {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
  } as Storage;
}

describe("resolveIsAdmin", () => {
  const allowlist = parseAdminEmailAllowlist("matthew@example.com, ops@nba.test");

  it("device ?admin=1 without allowlisted email", () => {
    const store = fakeStorage();
    expect(
      resolveIsAdmin({
        search: "?admin=1",
        storage: store,
        viewerEmail: "fan@example.com",
        adminEmails: allowlist,
      })
    ).toBe(true);
  });

  it("allowlisted email without device flag", () => {
    const store = fakeStorage();
    expect(viewerEmailIsAdmin("matthew@example.com", allowlist)).toBe(true);
    expect(
      resolveIsAdmin({
        search: "",
        storage: store,
        viewerEmail: "Matthew@Example.com",
        adminEmails: allowlist,
      })
    ).toBe(true);
    expect(
      resolveIsAdmin({
        search: "",
        storage: store,
        viewerEmail: "other@example.com",
        adminEmails: allowlist,
      })
    ).toBe(false);
  });

  it("?admin=0 clears device flag", () => {
    const store = fakeStorage();
    readAdminDeviceFlag("?admin=1", store);
    expect(store.getItem(ADMIN_STORAGE_KEY)).toBe("1");
    readAdminDeviceFlag("?admin=0", store);
    expect(
      resolveIsAdmin({
        search: "?admin=0",
        storage: store,
        viewerEmail: null,
        adminEmails: allowlist,
      })
    ).toBe(false);
  });
});