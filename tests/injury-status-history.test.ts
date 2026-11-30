import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import type { InjuryEntry } from "../lib/types";
import {
  emptyInjuryStatusHistory,
  injuryStatusHistoryEntryCount,
  loadInjuryStatusHistoryFile,
  recordInjuryStatusChanges,
  writeInjuryStatusHistoryFile,
  backfillInjuryStatusHistoryFromDataBranch,
  mergeInjuryStatusHistory,
} from "../lib/injury-status-history";
import {
  recentActiveStatusTransition,
  INJURY_STATUS_TRANSITION_WINDOW_MS,
} from "../lib/injury-status-history-ui";
import { injuriesByStatusScope } from "../lib/injury-status-scope";
import { persistJsonShrinkReason } from "../lib/espn-cache-guard";

function inj(
  playerId: string,
  name: string,
  status: InjuryEntry["status"],
  updatedAt: string,
  gameId = "g1"
): InjuryEntry {
  return {
    playerId,
    playerName: name,
    teamId: "1",
    teamName: "Team",
    gameId,
    status,
    source: "NBA",
    updatedAt,
  };
}

describe("injury status history", () => {
  it("does not fake Available → Out on first observation", () => {
    const next = [inj("newguy", "Out", "2026-11-28T06:00:00.000Z")];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: [],
      next,
      observedAt: "2026-11-28T06:00:00.000Z",
    });
    expect(updated.changes).toHaveLength(0);
  });

  it("records Questionable → Out when prior row exists", () => {
    const prev = [inj("curry", "Curry", "Questionable", "2026-11-28T00:00:00.000Z")];
    const next: InjuryEntry[] = [
      {
        ...inj("curry", "Curry", "Out", "2026-11-28T08:00:00.000Z"),
        statusChangedAt: "2026-11-28T08:00:00.000Z",
      },
    ];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: prev,
      next,
      observedAt: "2026-11-28T09:00:00.000Z",
    });
    expect(updated.changes).toHaveLength(1);
    expect(updated.changes[0]?.fromStatus).toBe("Questionable");
    expect(updated.changes[0]?.toStatus).toBe("Out");
    expect(updated.changes[0]?.observedAt).toBe("2026-11-28T08:00:00.000Z");
  });

  it("records Available → Questionable on injuries write compare", () => {
    const prev = [inj("p1", "Edey", "Available", "2026-11-28T00:00:00.000Z")];
    const next = [inj("p1", "Edey", "Questionable", "2026-11-28T06:00:00.000Z")];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: prev,
      next,
      observedAt: "2026-11-28T06:00:00.000Z",
    });
    expect(updated.changes).toHaveLength(1);
    expect(updated.changes[0]?.fromStatus).toBe("Available");
    expect(updated.changes[0]?.toStatus).toBe("Questionable");
  });

  it("dedupes identical transitions within the same minute", () => {
    const prev = [inj("p1", "Edey", "Available", "2026-11-28T00:00:00.000Z")];
    const next = [inj("p1", "Edey", "Questionable", "2026-11-28T06:00:00.000Z")];
    let h = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: prev,
      next,
      observedAt: "2026-11-28T06:00:00.000Z",
    });
    h = recordInjuryStatusChanges(h, {
      slateDate: "2026-11-28",
      previous: prev,
      next,
      observedAt: "2026-11-28T06:00:05.000Z",
    });
    expect(h.changes).toHaveLength(1);
  });

  it("surfaces 48h Active transitions for UI", () => {
    const now = new Date("2026-11-28T12:00:00.000Z");
    const history = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: [inj("edey", "Zach Edey", "Available", "2026-11-27T20:00:00.000Z")],
      next: [inj("edey", "Zach Edey", "Questionable", "2026-11-28T06:00:00.000Z")],
      observedAt: "2026-11-28T06:00:00.000Z",
    });
    const row = recentActiveStatusTransition(history, "edey", now, INJURY_STATUS_TRANSITION_WINDOW_MS);
    expect(row?.toStatus).toBe("Questionable");
    const stale = recentActiveStatusTransition(
      history,
      "edey",
      new Date(now.getTime() + INJURY_STATUS_TRANSITION_WINDOW_MS + 1)
    );
    expect(stale).toBeNull();
  });

  it("persist guard blocks >20% shrink on injury-status-history entry count", () => {
    const reason = persistJsonShrinkReason(
      "injury-status-history.json",
      100,
      50
    );
    expect(reason).toMatch(/injury-status-history/);
  });

  it("entry count helper matches changes length", () => {
    const h = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-28",
      previous: [inj("a", "A", "Questionable", "2026-11-27T00:00:00.000Z")],
      next: [inj("a", "A", "Out", "2026-11-28T01:00:00.000Z")],
      observedAt: "2026-11-28T01:00:00.000Z",
    });
    expect(injuryStatusHistoryEntryCount(h)).toBe(1);
  });

  it("backfills transitions from data-branch git history", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nba-inj-hist-"));
    const repo = path.join(tmp, "repo");
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" });
    try {
      fs.mkdirSync(repo, { recursive: true });
      execFileSync("git", ["init"], { cwd: repo, stdio: "pipe" });
      const slateDir = path.join(repo, "public/data/2026-11-28");
      fs.mkdirSync(slateDir, { recursive: true });
      const v1 = [inj("edey", "Zach Edey", "Available", "2026-11-28T00:00:00.000Z")];
      const v2 = [inj("edey", "Zach Edey", "Questionable", "2026-11-28T06:00:00.000Z")];
      fs.writeFileSync(path.join(slateDir, "injuries.json"), JSON.stringify(v1));
      git("add", ".");
      git("-c", "user.email=t@t.com", "-c", "user.name=T", "commit", "-m", "inj v1");
      fs.writeFileSync(path.join(slateDir, "injuries.json"), JSON.stringify(v2));
      git("add", ".");
      git(
        "-c",
        "user.email=t@t.com",
        "-c",
        "user.name=T",
        "commit",
        "-m",
        "inj v2",
        "--date",
        "2026-11-28T06:00:00+00:00"
      );
      git("branch", "-M", "data");
      const now = new Date("2026-11-28T12:00:00.000Z");
      const backfill = backfillInjuryStatusHistoryFromDataBranch(repo, now, 3);
      expect(backfill.changes.some((c) => c.playerId === "edey" && c.toStatus === "Questionable")).toBe(
        true
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("2026-12-01: long-term Out on new game — Simmons / Raynaud no fake Active→Out", () => {
    const priorScope = injuriesByStatusScope([
      inj("3907387", "Ben Simmons", "Out", "2026-10-21T04:22:00.000Z", "401910067"),
      inj("4898371", "Maxime Raynaud", "Out", "2026-11-25T21:38:00.000Z", "401910067"),
    ]);
    const next = [
      inj("3907387", "Ben Simmons", "Out", "2026-12-01T06:00:00.000Z", "401910099"),
      inj("4898371", "Maxime Raynaud", "Out", "2026-12-01T06:00:00.000Z", "401910099"),
    ];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-12-01",
      previous: [],
      next,
      observedAt: "2026-12-01T06:00:00.000Z",
      ctx: { priorSlatesByScope: priorScope },
    });
    expect(updated.changes).toHaveLength(0);
    const now = new Date("2026-12-01T12:00:00.000Z");
    expect(
      recentActiveStatusTransition(updated, "3907387", now, INJURY_STATUS_TRANSITION_WINDOW_MS, {
        gameId: "401910099",
      })
    ).toBeNull();
  });

  it("2026-12-01: Okpara Questionable→Out and Caleb Martin Q→Doubtful are real changes", () => {
    const prev = [
      inj("okpara", "Okpara", "Questionable", "2026-11-30T20:00:00.000Z", "401910050"),
    ];
    const next = [
      inj("okpara", "Okpara", "Out", "2026-12-01T05:00:00.000Z", "401910050"),
    ];
    let h = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-12-01",
      previous: prev,
      next,
      observedAt: "2026-12-01T05:00:00.000Z",
    });
    expect(h.changes).toHaveLength(1);
    expect(h.changes[0]?.fromStatus).toBe("Questionable");
    expect(h.changes[0]?.toStatus).toBe("Out");

    const prevMartin = [
      inj("caleb", "Caleb Martin", "Questionable", "2026-11-30T18:00:00.000Z", "401910051"),
    ];
    const nextMartin = [
      inj("caleb", "Caleb Martin", "Doubtful", "2026-12-01T04:00:00.000Z", "401910051"),
    ];
    h = recordInjuryStatusChanges(h, {
      slateDate: "2026-12-01",
      previous: prevMartin,
      next: nextMartin,
      observedAt: "2026-12-01T04:00:00.000Z",
    });
    expect(h.changes.filter((c) => c.playerId === "caleb")).toHaveLength(1);
    expect(h.changes.find((c) => c.playerId === "caleb")?.toStatus).toBe("Doubtful");
  });

  it("B2B prior-game Available row does not log change on next slate game", () => {
    const priorScope = injuriesByStatusScope([
      inj("p1", "Star", "Available", "2026-11-29T14:00:00.000Z", "401909888"),
    ]);
    const next = [inj("p1", "Star", "Out", "2026-12-01T06:00:00.000Z", "401909999")];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-12-01",
      previous: [],
      next,
      observedAt: "2026-12-01T06:00:00.000Z",
      ctx: { priorSlatesByScope: priorScope },
    });
    expect(updated.changes).toHaveLength(0);
  });

  it("distinct games on same team do not cross-compare status", () => {
    const prev = [
      inj("p1", "Star", "Available", "2026-11-30T12:00:00.000Z", "game-a"),
      inj("p1", "Star", "Out", "2026-11-30T12:00:00.000Z", "game-b"),
    ];
    const next = [
      inj("p1", "Star", "Out", "2026-11-30T18:00:00.000Z", "game-b"),
    ];
    const updated = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
      slateDate: "2026-11-30",
      previous: prev,
      next,
      observedAt: "2026-11-30T18:00:00.000Z",
    });
    expect(updated.changes).toHaveLength(0);
  });

  it("merges on-disk and backfill without duplicates", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nba-inj-merge-"));
    const filePath = path.join(dir, "injury-status-history.json");
  try {
      const onDisk = recordInjuryStatusChanges(emptyInjuryStatusHistory(), {
        slateDate: "2026-11-28",
        previous: [inj("x", "X", "Questionable", "2026-11-27T00:00:00.000Z")],
        next: [inj("x", "X", "Out", "2026-11-28T01:00:00.000Z")],
        observedAt: "2026-11-28T01:00:00.000Z",
      });
      writeInjuryStatusHistoryFile(filePath, onDisk);
      const loaded = loadInjuryStatusHistoryFile(filePath);
      const merged = mergeInjuryStatusHistory(loaded, onDisk);
      expect(merged.changes).toHaveLength(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});