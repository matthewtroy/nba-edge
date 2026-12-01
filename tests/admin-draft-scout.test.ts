import { describe, expect, it } from "vitest";
import { adminDraftPreviewActive } from "../lib/admin-draft-preview";
import { readAdminDeviceFlag } from "../lib/is-admin-device";

describe("admin draft scout visibility", () => {
  it("draft cards never visible without admin", () => {
    expect(
      adminDraftPreviewActive({
        isAdmin: false,
        officialInUse: false,
        building: true,
      })
    ).toBe(false);
  });

  it("?admin=1 enables preview when building", () => {
  const storage = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    } as Storage;
    expect(readAdminDeviceFlag("?admin=1", fakeStorage)).toBe(true);
    expect(
      adminDraftPreviewActive({
        isAdmin: true,
        officialInUse: false,
        building: true,
      })
    ).toBe(true);
  });
});