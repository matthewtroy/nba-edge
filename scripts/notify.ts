import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { InjuryEntry, SlateGame } from "../lib/types.js";
import { injuryStaleAlert, INJURY_STALE_MS } from "../lib/injury-stale-alert.js";
import {
  DEFAULT_NOTIFY_PREFS,
  NOTIFY_TYPES,
  emptyNotifyState,
  type NotifyStateFile,
  type PushSubscriptionRow,
} from "../lib/notify-events.js";
import { inQuietHours } from "../lib/notify-quiet-hours.js";
import { injuriesByPlayerId } from "../lib/player-eligibility.js";
import { playerPlayedLastTeamGame } from "../lib/injury-status-meta.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { teamGamesChronological } from "../lib/teammate-log-absence.js";
import { loadOfficialCard } from "../lib/official-card.js";
import { slateDataDir } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import { scoutAlertCandidates, formatScoutAlertBody, scoutAlertRunId } from "../lib/scout-alert.js";
import { DRAFT_PLAYBOOK_FILE } from "../lib/draft-card-file.js";
import type { PickLeg } from "../lib/types.js";
import type { DraftPlaybookFile } from "../lib/draft-card-file.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public/data");
const STATE_FILE = "notify-state.json";

function loadEnv(key: string): string | undefined {
  const v = process.env[key]?.trim();
  return v || undefined;
}

function supabaseAdmin(): SupabaseClient | null {
  const url = loadEnv("NBA_EDGE_SUPABASE_URL");
  const key = loadEnv("NBA_EDGE_SUPABASE_SECRET_KEY");
  if (!url || !key) {
    console.log("notify: skip — missing NBA_EDGE_SUPABASE_URL or NBA_EDGE_SUPABASE_SECRET_KEY");
    return null;
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function configureVapid(): boolean {
  const publicKey = loadEnv("NBA_EDGE_VAPID_PUBLIC_KEY");
  const privateKey = loadEnv("NBA_EDGE_VAPID_PRIVATE_KEY");
  const subject = loadEnv("NBA_EDGE_VAPID_SUBJECT") ?? "mailto:nba-edge@cursor.dev";
  if (!publicKey || !privateKey) {
    console.log("notify: skip — missing VAPID keys");
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

function loadNotifyState(): NotifyStateFile {
  const p = path.join(outDir, STATE_FILE);
  if (!fs.existsSync(p)) return emptyNotifyState(new Date());
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as NotifyStateFile;
    if (raw?.version === 1) return raw;
  } catch {
    /* corrupt */
  }
  return emptyNotifyState(new Date());
}

function writeNotifyState(state: NotifyStateFile): void {
  state.updatedAt = new Date().toISOString();
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
}

function userPrefs(row: PushSubscriptionRow): typeof DEFAULT_NOTIFY_PREFS {
  const raw = row.prefs ?? {};
  return {
    ...DEFAULT_NOTIFY_PREFS,
    ...raw,
    types: { ...DEFAULT_NOTIFY_PREFS.types, ...(raw.types as Record<string, boolean>) },
  };
}

function alreadySent(state: NotifyStateFile, userId: string, typeId: string, runId: string): boolean {
  return state.lastSent[userId]?.[typeId] === runId;
}

function markSent(state: NotifyStateFile, userId: string, typeId: string, runId: string): void {
  const row = state.lastSent[userId] ?? {};
  row[typeId] = runId;
  state.lastSent[userId] = row;
}

function statusRank(s: string): number {
  if (s === "Out") return 4;
  if (s === "Doubtful") return 3;
  if (s === "Questionable") return 2;
  if (s === "Probable") return 1;
  return 0;
}

interface PendingPush {
  userId: string;
  typeId: string;
  title: string;
  body: string;
  tag: string;
  url?: string;
}

function loadSlateInjuries(date: string): { current: InjuryEntry[]; prior: InjuryEntry[] } {
  const dir = slateDataDir(outDir, date);
  const curPath = path.join(dir, "injuries.json");
  const current = fs.existsSync(curPath)
    ? (JSON.parse(fs.readFileSync(curPath, "utf8")) as InjuryEntry[])
    : [];
  return { current, prior: [] };
}

function loadSlateGames(date: string): SlateGame[] {
  const p = path.join(slateDataDir(outDir, date), "slate.json");
  if (!fs.existsSync(p)) return [];
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as SlateGame[];
  } catch {
    return [];
  }
}

function buildInjuryEvents(
  slateDate: string,
  now: Date
): { type2: string[]; type1: string[]; type4: string[] } {
  const { current } = loadSlateInjuries(slateDate);
  const official = loadOfficialCard(slateDataDir(outDir, slateDate));
  const locked = official?.injuries ?? [];
  const lockedMap = injuriesByPlayerId(locked);
  const cache = loadGameLogCache(outDir);
  const teamIds = new Set(current.map((i) => i.teamId));
  const teamPlayerIds = new Map<string, string[]>();
  for (const [pid, row] of Object.entries(cache)) {
    const teamId = row.logs?.find((g) => g.teamId)?.teamId;
    if (!teamId || !teamIds.has(teamId)) continue;
    const arr = teamPlayerIds.get(teamId) ?? [];
    if (!arr.includes(pid)) arr.push(pid);
    teamPlayerIds.set(teamId, arr);
  }

  const type1: string[] = [];
  const type2: string[] = [];
  const type4: string[] = [];

  for (const inj of current) {
    const lockedRow = lockedMap.get(inj.playerId);
    if (!lockedRow) {
      const logs = cache[inj.playerId]?.logs;
      const teamGames = teamGamesChronological(
        new Map(Object.entries(cache).map(([k, v]) => [k, v.logs])),
        teamPlayerIds.get(inj.teamId) ?? []
      );
      if (playerPlayedLastTeamGame(logs, teamGames) && statusRank(inj.status) >= 2) {
        type2.push(`${inj.playerName} — ${inj.status} (new on report)`);
      }
      continue;
    }
    if (statusRank(inj.status) > statusRank(lockedRow.status)) {
      type4.push(`${inj.playerName}: ${lockedRow.status} → ${inj.status}`);
    } else if (statusRank(inj.status) > statusRank("Available")) {
      type1.push(`${inj.playerName}: ${inj.status}`);
    }
  }
  return { type1, type2, type4 };
}

export interface RunNotifyOpts {
  source: "pipeline" | "injury-sweep";
  injuryOnly?: boolean;
}

export async function runNotify(opts: RunNotifyOpts): Promise<void> {
  const sb = supabaseAdmin();
  if (!sb || !configureVapid()) return;

  const { data: subs, error } = await sb.from("push_subscriptions").select("*");
  if (error) {
    console.error("notify: supabase read failed", error.message);
    return;
  }
  if (!subs?.length) {
    console.log("notify: no subscriptions");
    return;
  }

  const now = new Date();
  const runId = now.toISOString().slice(0, 16);
  const state = loadNotifyState();
  const index = loadDataIndexFile(outDir);
  const slateDate =
    index?.dates?.find((d) => d.status === "official")?.date ??
    index?.dates?.[0]?.date ??
    index?.nextSlateDate;
  const events = slateDate ? buildInjuryEvents(slateDate, now) : { type1: [], type2: [], type4: [] };

  let staleAlertBody: string | undefined;
  let stalePeriodKey: string | undefined;
  if (slateDate) {
    const { current } = loadSlateInjuries(slateDate);
    const slate = loadSlateGames(slateDate);
    const metaPath = path.join(slateDataDir(outDir, slateDate), "meta.json");
    let metaUpdated: string | undefined;
    if (fs.existsSync(metaPath)) {
      try {
        metaUpdated = (JSON.parse(fs.readFileSync(metaPath, "utf8")) as { lastUpdated?: string })
          .lastUpdated;
      } catch {
        /* ignore */
      }
    }
    const alert = injuryStaleAlert(current, slate, now, metaUpdated);
    if (alert.stale && alert.message) {
      staleAlertBody = alert.message;
      const freshMs = alert.freshAt ? Date.parse(alert.freshAt) : now.getTime();
      const period = Math.floor((now.getTime() - freshMs) / INJURY_STALE_MS);
      stalePeriodKey = `stale-inj-${slateDate}-${period}`;
    }
  }

  let scoutAlerts: ReturnType<typeof scoutAlertCandidates> = [];
  if (process.env.PIPELINE_SCOUT === "1" && slateDate) {
    const slateDir = slateDataDir(outDir, slateDate);
    const picksPath = path.join(slateDir, "picks.json");
    const playbookPath = path.join(slateDir, DRAFT_PLAYBOOK_FILE);
    const official = loadOfficialCard(slateDir);
    if (fs.existsSync(picksPath) && !official?.publishedAt) {
      const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
      let situations: DraftPlaybookFile["situations"] = [];
      if (fs.existsSync(playbookPath)) {
        situations = (JSON.parse(fs.readFileSync(playbookPath, "utf8")) as DraftPlaybookFile)
          .situations;
      }
      scoutAlerts = scoutAlertCandidates(picks, situations, new Map());
    }
  }

  const pending: PendingPush[] = [];
  const officialPublished =
    opts.source === "pipeline" &&
    !opts.injuryOnly &&
    process.env.PIPELINE_EVENING_PRIMARY === "1";

  for (const row of subs as PushSubscriptionRow[]) {
    const prefs = userPrefs(row);
    if (!prefs.enabled) continue;
    const quiet = inQuietHours(
      now,
      prefs.quietHoursStart,
      prefs.quietHoursEnd,
      prefs.timezone
    );

    const queue = (typeId: string, title: string, body: string, tag: string) => {
      if (!prefs.types[typeId]) return;
      if (alreadySent(state, row.user_id, typeId, runId)) return;
      if (quiet && typeId !== NOTIFY_TYPES.QUIET_DIGEST) {
        const digest = state.quietDigest[row.user_id] ?? [];
        digest.push(`${title}: ${body}`);
        state.quietDigest[row.user_id] = digest.slice(-20);
        return;
      }
      pending.push({ userId: row.user_id, typeId, title, body, tag });
      markSent(state, row.user_id, typeId, runId);
    };

    if (prefs.types[NOTIFY_TYPES.INJURY_WORSEN] && events.type1[0]) {
      queue(
        NOTIFY_TYPES.INJURY_WORSEN,
        "Injury update",
        events.type1.slice(0, 3).join(" · "),
        `injury-worsen-${slateDate}`
      );
    }
    if (prefs.types[NOTIFY_TYPES.INJURY_NEW] && events.type2[0]) {
      queue(
        NOTIFY_TYPES.INJURY_NEW,
        "New injury report",
        events.type2.slice(0, 3).join(" · "),
        `injury-new-${slateDate}`
      );
    }
    if (
      prefs.types[NOTIFY_TYPES.INJURY_SINCE_CARD] &&
      events.type4[0] &&
      !events.type1.length
    ) {
      queue(
        NOTIFY_TYPES.INJURY_SINCE_CARD,
        "Injury since card",
        events.type4.slice(0, 3).join(" · "),
        `injury-card-${slateDate}`
      );
    } else if (prefs.types[NOTIFY_TYPES.INJURY_SINCE_CARD] && events.type4[0]) {
      /* dedupe with type 1 — skip type 4 when type 1 fires for same run */
    }
    if (officialPublished && prefs.types[NOTIFY_TYPES.EVENING_PUBLISH]) {
      queue(
        NOTIFY_TYPES.EVENING_PUBLISH,
        "Tonight's card",
        "Official card refresh is live",
        `evening-${slateDate}`
      );
    }
    if (officialPublished && prefs.types[NOTIFY_TYPES.OFFICIAL_CARD]) {
      queue(NOTIFY_TYPES.OFFICIAL_CARD, "Official card", "Published for tonight", `card-${slateDate}`);
    }

    const adminDevice = prefs.adminDevice === true;
    if (adminDevice && scoutAlerts.length) {
      for (const c of scoutAlerts.slice(0, 3)) {
        const tag = scoutAlertRunId(c.legId, slateDate ?? runId);
        if (
          prefs.types[NOTIFY_TYPES.SCOUT_EARLY_VALUE] &&
          !alreadySent(state, row.user_id, NOTIFY_TYPES.SCOUT_EARLY_VALUE, tag)
        ) {
          if (quiet) {
            const digest = state.quietDigest[row.user_id] ?? [];
            digest.push(`Scout: ${formatScoutAlertBody(c)}`);
            state.quietDigest[row.user_id] = digest.slice(-20);
          } else {
            pending.push({
              userId: row.user_id,
              typeId: NOTIFY_TYPES.SCOUT_EARLY_VALUE,
              title: "Early value (scout)",
              body: formatScoutAlertBody(c),
              tag,
            });
            markSent(state, row.user_id, NOTIFY_TYPES.SCOUT_EARLY_VALUE, tag);
          }
        }
      }
    }
    if (
      staleAlertBody &&
      stalePeriodKey &&
      adminDevice &&
      prefs.types[NOTIFY_TYPES.STALE_INJURY_ADMIN] &&
      !alreadySent(state, row.user_id, NOTIFY_TYPES.STALE_INJURY_ADMIN, stalePeriodKey)
    ) {
      pending.push({
        userId: row.user_id,
        typeId: NOTIFY_TYPES.STALE_INJURY_ADMIN,
        title: "Stale injury data",
        body: staleAlertBody,
        tag: stalePeriodKey,
      });
      markSent(state, row.user_id, NOTIFY_TYPES.STALE_INJURY_ADMIN, stalePeriodKey);
    }

    if (quiet && (state.quietDigest[row.user_id]?.length ?? 0) > 0) {
      const lines = state.quietDigest[row.user_id] ?? [];
      if (!alreadySent(state, row.user_id, NOTIFY_TYPES.QUIET_DIGEST, runId)) {
        pending.push({
          userId: row.user_id,
          typeId: NOTIFY_TYPES.QUIET_DIGEST,
          title: "NBA Edge digest",
          body: lines.slice(-5).join(" · "),
          tag: `digest-${runId}`,
        });
        markSent(state, row.user_id, NOTIFY_TYPES.QUIET_DIGEST, runId);
        state.quietDigest[row.user_id] = [];
      }
    }
  }

  const subsByUser = new Map(subs.map((s) => [s.user_id, s as PushSubscriptionRow]));
  let sent = 0;
  let removed = 0;
  for (const msg of pending) {
    const sub = subsByUser.get(msg.userId);
    if (!sub) continue;
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: msg.title,
          body: msg.body,
          tag: msg.tag,
          url: msg.url ?? "/nba-edge/",
        })
      );
      sent++;
    } catch (e: unknown) {
      const status = (e as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        await sb.from("push_subscriptions").delete().eq("id", sub.id);
        removed++;
      } else {
        console.warn("notify push failed", msg.userId, status, e);
      }
    }
  }

  writeNotifyState(state);
  console.log(`notify: sent ${sent}, removed ${removed} stale subscriptions`);
}

if (process.argv[1]?.endsWith("notify.ts")) {
  const injuryOnly = process.argv.includes("--injury-only");
  runNotify({ source: injuryOnly ? "injury-sweep" : "pipeline", injuryOnly }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}