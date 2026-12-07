import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import { injuryStaleAlert, INJURY_STALE_MS } from "../lib/injury-stale-alert.js";
import {
  DEFAULT_NOTIFY_PREFS,
  NOTIFY_TYPES,
  emptyNotifyState,
  migrateNotifyState,
  type NotifyStateFile,
  type PushSubscriptionRow,
} from "../lib/notify-events.js";
import { inQuietHours } from "../lib/notify-quiet-hours.js";
import { slateDataDir } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import { scoutAlertCandidates, formatScoutAlertBody, scoutAlertRunId } from "../lib/scout-alert.js";
import { DRAFT_PLAYBOOK_FILE } from "../lib/draft-card-file.js";
import type { DraftPlaybookFile } from "../lib/draft-card-file.js";
import { loadOfficialCard } from "../lib/official-card.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import {
  buildCardAlertPushes,
  buildInjuryDowngradePushes,
  buildNewAnglePushes,
  buildOfficialCardPush,
  markNotifyDedup,
  notifyDedupSent,
  pushSubscriptionStale,
  type NotifyPushPayload,
} from "../lib/notify-triggers.js";
import { buildFastInjuryReportPushes } from "../lib/fast-injury-notify.js";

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
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    return migrateNotifyState(raw, new Date());
  } catch {
    return emptyNotifyState(new Date());
  }
}

function writeNotifyState(state: NotifyStateFile): void {
  state.updatedAt = new Date().toISOString();
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
}

function userPrefs(row: PushSubscriptionRow): typeof DEFAULT_NOTIFY_PREFS & {
  quietHoursEnabled: boolean;
  adminDevice?: boolean;
} {
  const raw = row.prefs ?? {};
  return {
    ...DEFAULT_NOTIFY_PREFS,
    ...raw,
    quietHoursEnabled: raw.quietHoursEnabled === true,
    types: { ...DEFAULT_NOTIFY_PREFS.types, ...(raw.types as Record<string, boolean>) },
    adminDevice: raw.adminDevice === true,
  };
}

function loadSlateInjuries(date: string): InjuryEntry[] {
  const curPath = path.join(slateDataDir(outDir, date), "injuries.json");
  if (!fs.existsSync(curPath)) return [];
  try {
    return JSON.parse(fs.readFileSync(curPath, "utf8")) as InjuryEntry[];
  } catch {
    return [];
  }
}

function loadSlatePicks(date: string): PickLeg[] {
  const p = path.join(slateDataDir(outDir, date), "picks.json");
  if (!fs.existsSync(p)) return [];
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as PickLeg[];
  } catch {
    return [];
  }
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

function loadSlateMultis(date: string) {
  const p = path.join(slateDataDir(outDir, date), "multis.json");
  if (!fs.existsSync(p)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as { bets?: unknown[] };
    return (raw.bets ?? []) as import("../lib/types.js").MultiBet[];
  } catch {
    return [];
  }
}

function collectGlobalPushes(
  state: NotifyStateFile,
  slateDate: string | undefined,
  opts: RunNotifyOpts
): NotifyPushPayload[] {
  if (!slateDate) return [];
  const current = loadSlateInjuries(slateDate);
  const picks = loadSlatePicks(slateDate);
  const official = loadOfficialCard(slateDataDir(outDir, slateDate));
  const cache = loadGameLogCache(outDir);
  const logsByPlayer = new Map(
    Object.entries(cache).map(([id, row]) => [id, row.logs] as const)
  );

  const pushes: NotifyPushPayload[] = [];
  const teamPlayerIdsByTeam = new Map<string, string[]>();
  for (const [playerId, row] of Object.entries(cache)) {
    const teamId = row.teamId;
    if (!teamId) continue;
    const arr = teamPlayerIdsByTeam.get(teamId) ?? [];
    if (!arr.includes(playerId)) arr.push(playerId);
    teamPlayerIdsByTeam.set(teamId, arr);
  }

  if (opts.fastInjuryFormat) {
    pushes.push(
      ...buildFastInjuryReportPushes({
        slateDate,
        dataRoot: outDir,
        now: new Date(),
        priorByPlayer: state.injuryStatusByPlayer,
        current,
        picks,
        logsByPlayer,
        teamPlayerIdsByTeam,
      })
    );
  } else {
    pushes.push(
      ...buildInjuryDowngradePushes({
        slateDate,
        priorByPlayer: state.injuryStatusByPlayer,
        current,
        picks,
        logsByPlayer,
      })
    );
  }

  const angle = buildNewAnglePushes({
    slateDate,
    picks,
    injuries: current,
    seenLegIds: new Set(state.seenAngleLegIds),
  });
  if (!opts.injuryOnly) {
    pushes.push(...angle.pushes);
    state.seenAngleLegIds = [...new Set([...state.seenAngleLegIds, ...angle.newSeen])];
  }

  if (official?.publishedAt && official.injuries?.length) {
    const cardLegIds = new Set<string>();
    for (const m of official.multis ?? []) {
      for (const id of m.legs) cardLegIds.add(id);
    }
    const cardLegs = picks.filter((p) => cardLegIds.has(p.id));
    pushes.push(
      ...buildCardAlertPushes({
        slateDate,
        locked: official.injuries,
        current,
        cardLegs,
      })
    );
  }

  if (
    opts.source === "pipeline" &&
    !opts.injuryOnly &&
    process.env.PIPELINE_EVENING_PRIMARY === "1" &&
    official?.publishedAt
  ) {
    const cardPush = buildOfficialCardPush({
      slateDate,
      multis: loadSlateMultis(slateDate),
    });
    if (cardPush) pushes.push(cardPush);
  }

  const nextSnapshot: Record<string, string> = { ...state.injuryStatusByPlayer };
  for (const inj of current) nextSnapshot[inj.playerId] = inj.status;
  state.injuryStatusByPlayer = nextSnapshot;

  return pushes;
}

export interface RunNotifyOpts {
  source: "pipeline" | "injury-sweep";
  injuryOnly?: boolean;
  fastInjuryFormat?: boolean;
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
  const state = loadNotifyState();
  const index = loadDataIndexFile(outDir);
  const slateDate =
    index?.dates?.find((d) => d.status === "official")?.date ??
    index?.dates?.[0]?.date ??
    index?.nextSlateDate;

  const globalPushes = collectGlobalPushes(state, slateDate, opts);

  let staleAlertBody: string | undefined;
  let stalePeriodKey: string | undefined;
  if (slateDate) {
    const current = loadSlateInjuries(slateDate);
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

  const pending: (NotifyPushPayload & { userId: string })[] = [];

  for (const row of subs as PushSubscriptionRow[]) {
    const prefs = userPrefs(row);
    if (!prefs.enabled) continue;
    const quiet =
      prefs.quietHoursEnabled &&
      inQuietHours(now, prefs.quietHoursStart, prefs.quietHoursEnd, prefs.timezone);

    const queue = (msg: NotifyPushPayload) => {
      if (!prefs.types[msg.typeId]) return;
      if (notifyDedupSent(state, row.user_id, msg.dedupKey)) return;
      if (quiet && msg.typeId !== NOTIFY_TYPES.QUIET_DIGEST) {
        const digest = state.quietDigest[row.user_id] ?? [];
        digest.push(`${msg.title}: ${msg.body}`);
        state.quietDigest[row.user_id] = digest.slice(-20);
        return;
      }
      pending.push({ ...msg, userId: row.user_id });
      markNotifyDedup(state, row.user_id, msg.dedupKey, now.toISOString());
    };

    for (const msg of globalPushes) queue(msg);

    const adminDevice = prefs.adminDevice === true;
    if (adminDevice && scoutAlerts.length && slateDate) {
      for (const c of scoutAlerts.slice(0, 3)) {
        const dedupKey = scoutAlertRunId(c.legId, slateDate);
        if (
          prefs.types[NOTIFY_TYPES.SCOUT_EARLY_VALUE] &&
          !notifyDedupSent(state, row.user_id, dedupKey)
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
              tag: dedupKey,
              dedupKey,
              url: "/nba-edge/?tab=picks",
            });
            markNotifyDedup(state, row.user_id, dedupKey, now.toISOString());
          }
        }
      }
    }
    if (
      staleAlertBody &&
      stalePeriodKey &&
      adminDevice &&
      prefs.types[NOTIFY_TYPES.STALE_INJURY_ADMIN] &&
      !notifyDedupSent(state, row.user_id, stalePeriodKey)
    ) {
      pending.push({
        userId: row.user_id,
        typeId: NOTIFY_TYPES.STALE_INJURY_ADMIN,
        title: "Stale injury data",
        body: staleAlertBody,
        tag: stalePeriodKey,
        dedupKey: stalePeriodKey,
        url: "/nba-edge/?tab=injuries",
      });
      markNotifyDedup(state, row.user_id, stalePeriodKey, now.toISOString());
    }

    if (quiet && (state.quietDigest[row.user_id]?.length ?? 0) > 0) {
      const lines = state.quietDigest[row.user_id] ?? [];
      const digestKey = `digest-${now.toISOString().slice(0, 16)}`;
      if (!notifyDedupSent(state, row.user_id, digestKey)) {
        pending.push({
          userId: row.user_id,
          typeId: NOTIFY_TYPES.QUIET_DIGEST,
          title: "NBA Edge digest",
          body: lines.slice(-5).join(" · "),
          tag: digestKey,
          dedupKey: digestKey,
          url: "/nba-edge/?tab=today",
        });
        markNotifyDedup(state, row.user_id, digestKey, now.toISOString());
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
      if (pushSubscriptionStale(status)) {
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