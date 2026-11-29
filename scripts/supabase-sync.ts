import fs from "fs";
import path from "path";
import { DEFAULT_ODDS_MONTHLY_LIMIT } from "../lib/odds-credits-resolve.js";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import type { DefenseRatingsBundle } from "../lib/defense-ratings.js";
import type { ModelPlayer } from "./model-engine.js";
import type { GameInjuryRank } from "../lib/game-injury-ranking.js";
import { loadSupabaseConfig } from "./lib/supabase-env.js";
import { normalizePlayerName } from "../lib/player-names.js";
import type { OddsCacheFile } from "./odds-schedule.js";
import type { OfficialCardFile } from "../lib/official-card-time.js";

export type SupabaseUpsertClient = {
  upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<void>;
  fromSelect<T>(table: string, query: Record<string, string>): Promise<T | null>;
  fromSelectMany?<T>(table: string, query: Record<string, string>): Promise<T[]>;
  insert(table: string, row: Record<string, unknown>): Promise<{ id?: string }>;
};

export type SupabaseConnectResult =
  | { client: SupabaseUpsertClient; skipReason?: undefined }
  | { client: null; skipReason: string };

export interface SyncCounts {
  teams: number;
  players: number;
  games: number;
  injuries: number;
  injuriesSkippedInvalidId: number;
  logs: number;
  slates: number;
  projections: number;
  oddsPulls: number;
  oddsPrices: number;
  oddsBudget: number;
  defenseRows: number;
  paceRows: number;
}

export async function createSupabaseClient(
  rootDir: string
): Promise<SupabaseConnectResult> {
  const { url, secretKey } = loadSupabaseConfig(rootDir);
  if (!url && !secretKey) {
    return { client: null, skipReason: "NBA_EDGE_SUPABASE_URL or SECRET_KEY not set" };
  }
  if (!url) {
    return { client: null, skipReason: "NBA_EDGE_SUPABASE_URL not set" };
  }
  if (!secretKey) {
    return { client: null, skipReason: "NBA_EDGE_SUPABASE_SECRET_KEY not set" };
  }
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 0 } },
      global: { headers: { "X-Client-Info": "nba-edge-pipeline-rest" } },
    });
    const wrapper: SupabaseUpsertClient = {
      async upsert(table, rows, onConflict) {
        if (!rows.length) return;
        const { error } = await client.from(table).upsert(rows, { onConflict });
        if (error) throw new Error(error.message);
      },
      async fromSelect(table, query) {
        let q = client.from(table).select("*");
        for (const [k, v] of Object.entries(query)) {
          q = q.eq(k, v);
        }
        const { data, error } = await q.maybeSingle();
        if (error) throw new Error(error.message);
        return data as never;
      },
      async fromSelectMany(table, query) {
        let q = client.from(table).select("*");
        for (const [k, v] of Object.entries(query)) {
          q = q.eq(k, v);
        }
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return (data ?? []) as never;
      },
      async insert(table, row) {
        const { data, error } = await client.from(table).insert(row).select("id").single();
        if (error) throw new Error(error.message);
        return { id: (data as { id?: string })?.id };
      },
    };
    return { client: wrapper };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { client: null, skipReason: `client init failed: ${msg}` };
  }
}

function mapGameStatus(status: string): string {
  const s = status.toLowerCase();
  if (s.includes("final")) return "final";
  if (s.includes("progress") || s.includes("halftime")) return "in_progress";
  return "scheduled";
}

function injurySource(source: string): "espn" | "nba_official" {
  return source === "NBA Official" ? "nba_official" : "espn";
}

/** ESPN athlete ids are numeric; skip synthetic/missing ids for players + injuries. */
export function isEspnPlayerId(id: unknown): boolean {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  return /^\d{2,}$/.test(trimmed);
}

export type SyncRunResult = {
  counts: SyncCounts;
  failed: string[];
};

export interface SlateSyncBundle {
  slateDate: string;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  players: ModelPlayer[];
  picks?: PickLeg[];
  ranking: GameInjuryRank[];
  pullTrigger?: string;
  creditsUsed?: number;
  creditsRemaining?: number;
  gamesPulled?: string[];
  oddsPayloads?: unknown[];
  pulledAt?: string;
  slateStatus?: "draft" | "official" | "locked";
  cache?: OddsCacheFile;
  officialCard?: OfficialCardFile;
  defense?: DefenseRatingsBundle;
}

function flattenPayloadPrices(
  payloads: unknown[],
  playerByNorm: Map<string, string>,
  gameByPlayer: Map<string, string>
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (const ev of payloads) {
    if (!ev) continue;
    const e = ev as {
      id?: string;
      bookmakers?: {
        title: string;
        markets?: {
          key: string;
          outcomes?: { name: string; price: number; description?: string; point?: number }[];
        }[];
      }[];
    };
    for (const bm of e.bookmakers ?? []) {
      for (const market of bm.markets ?? []) {
        for (const out of market.outcomes ?? []) {
          const player = out.description?.trim() ?? "";
          if (!player) continue;
          const norm = normalizePlayerName(player);
          const playerId = playerByNorm.get(norm);
          const gameId = playerId ? gameByPlayer.get(playerId) : e.id;
          if (!playerId || !gameId) continue;
          const line =
            out.point ?? Number(out.name.match(/(\d+(?:\.\d+)?)/)?.[1] ?? 0);
          rows.push({
            player_id: playerId,
            game_id: gameId,
            market: market.key,
            line,
            bookie: bm.title,
            price: out.price,
          });
        }
      }
    }
  }
  return rows;
}

function pricesFromOddsMap(
  oddsMap: Record<string, { price: number; bookie: string }>,
  playerByNorm: Map<string, string>,
  gameByPlayer: Map<string, string>
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (const [key, v] of Object.entries(oddsMap)) {
    const [name, market, lineStr] = key.split("|");
    const playerId = playerByNorm.get(name) ?? playerByNorm.get(normalizePlayerName(name));
    const gameId = playerId ? gameByPlayer.get(playerId) : undefined;
    if (!playerId || !gameId) continue;
    const apiMarket =
      market === "pts"
        ? "player_points"
        : market === "reb"
          ? "player_rebounds"
          : market === "ast"
            ? "player_assists"
            : market === "3pm"
              ? "player_threes"
              : market;
    rows.push({
      player_id: playerId,
      game_id: gameId,
      market: apiMarket,
      line: Number(lineStr),
      bookie: v.bookie,
      price: v.price,
    });
  }
  return rows;
}

export type OddsPriceRow = {
  pull_id?: string;
  player_id: string;
  game_id: string;
  market: string;
  line: number;
  bookie: string;
  price: number;
};

/** Keep best (highest decimal) price per idempotent upsert key. */
const INJURY_REPORT_TZ = "America/New_York";

/** Report calendar day in US Eastern for idempotent injury_reports keys. */
export function injuryReportDayEt(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: INJURY_REPORT_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/** Keep one injury row per player/source/status/report ET day (ESPN updatedAt). */
export function dedupeInjuryReportsByTime(injuries: InjuryEntry[]): {
  rows: InjuryEntry[];
  dropped: number;
} {
  const best = new Map<string, InjuryEntry>();
  for (const inj of injuries) {
    const reported = inj.updatedAt ?? "";
    const day = injuryReportDayEt(reported);
    const key = `${inj.playerId}|${injurySource(inj.source)}|${inj.status}|${day}`;
    const prev = best.get(key);
    if (!prev || new Date(reported) >= new Date(prev.updatedAt)) {
      best.set(key, inj);
    }
  }
  const rows = [...best.values()];
  return { rows, dropped: Math.max(0, injuries.length - rows.length) };
}

export function dedupeOddsPriceRows(rows: OddsPriceRow[]): OddsPriceRow[] {
  const best = new Map<string, OddsPriceRow>();
  for (const r of rows) {
    const pullId = r.pull_id ?? "";
    const key = `${pullId}|${r.player_id}|${r.market}|${r.line}|${r.bookie}`;
    const prev = best.get(key);
    if (!prev || r.price >= prev.price) best.set(key, r);
  }
  return [...best.values()];
}

export async function syncRunToSupabase(
  client: SupabaseUpsertClient,
  bundle: SlateSyncBundle
): Promise<SyncRunResult> {
  const counts: SyncCounts = {
    teams: 0,
    players: 0,
    games: 0,
    injuries: 0,
    injuriesSkippedInvalidId: 0,
    logs: 0,
    slates: 0,
    projections: 0,
    oddsPulls: 0,
    oddsPrices: 0,
    oddsBudget: 0,
    defenseRows: 0,
    paceRows: 0,
  };
  const failed: string[] = [];

  const injuryDedupe = dedupeInjuryReportsByTime(bundle.injuries);
  const injuriesDeduped = injuryDedupe.rows;
  if (injuryDedupe.dropped > 0) {
    console.log(
      `supabase sync: injury dedupe dropped ${injuryDedupe.dropped} row(s) (${bundle.injuries.length} → ${injuriesDeduped.length})`
    );
  }

  let injuriesSkippedInvalidId = 0;
  for (const inj of injuriesDeduped) {
    if (!isEspnPlayerId(inj.playerId)) injuriesSkippedInvalidId += 1;
  }
  counts.injuriesSkippedInvalidId = injuriesSkippedInvalidId;
  if (injuriesSkippedInvalidId > 0) {
    console.log(
      `supabase sync: skipped ${injuriesSkippedInvalidId} injury row(s) with missing or invalid player id`
    );
  }

  const tryTable = async (table: string, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`supabase sync: ${table} failed: ${msg}`);
      failed.push(table);
    }
  };

  const teamRows = new Map<string, { id: string; name: string }>();
  for (const g of bundle.slate) {
    teamRows.set(g.homeTeamId, { id: g.homeTeamId, name: g.homeTeam });
    teamRows.set(g.awayTeamId, { id: g.awayTeamId, name: g.awayTeam });
  }
  for (const inj of bundle.injuries) {
    if (inj.teamId && inj.teamName) {
      teamRows.set(inj.teamId, { id: inj.teamId, name: inj.teamName });
    }
  }
  const teams = [...teamRows.values()];
  await tryTable("teams", async () => {
    await client.upsert("teams", teams, "id");
    counts.teams = teams.length;
  });

  const onSlate = (teamId: string) =>
    bundle.slate.some((g) => g.homeTeamId === teamId || g.awayTeamId === teamId);

  const slatePlayers = bundle.players.filter(
    (p) => onSlate(p.teamId) && isEspnPlayerId(p.id)
  );
  const playerById = new Map(
    slatePlayers.map((p) => [
      p.id,
      {
        id: p.id,
        team_id: p.teamId,
        full_name: p.name,
        headshot_url: p.headshotUrl,
        position: p.position ?? null,
      },
    ])
  );
  for (const inj of injuriesDeduped) {
    if (!isEspnPlayerId(inj.playerId) || playerById.has(inj.playerId)) continue;
    playerById.set(inj.playerId, {
      id: inj.playerId,
      team_id: inj.teamId,
      full_name: inj.playerName,
      headshot_url: "",
      position: "",
    });
  }
  const playerRows = [...playerById.values()];
  await tryTable("players", async () => {
    await client.upsert("players", playerRows, "id");
    counts.players = playerRows.length;
  });

  const gameRows = bundle.slate.map((g) => ({
    id: g.id,
    slate_date: bundle.slateDate,
    start_time: g.startTime,
    start_time_sydney: g.startTimeSydney,
    home_team_id: g.homeTeamId,
    away_team_id: g.awayTeamId,
    spread: g.spread ?? null,
    total: g.total ?? null,
    home_b2b: g.homeB2B,
    away_b2b: g.awayB2B,
    status: mapGameStatus(g.status),
  }));
  await tryTable("games", async () => {
    await client.upsert("games", gameRows, "id");
    counts.games = gameRows.length;
  });

  const injRows = injuriesDeduped
    .filter((i) => isEspnPlayerId(i.playerId))
    .map((i) => ({
      player_id: i.playerId,
      team_id: i.teamId,
      game_id: i.gameId || null,
      status: i.status,
      source: injurySource(i.source),
      reported_at: i.updatedAt,
      payload: { player_name: i.playerName, team_name: i.teamName },
    }));
  await tryTable("injury_reports", async () => {
    await client.upsert(
      "injury_reports",
      injRows,
      "player_id,source,status,reported_et_date"
    );
    counts.injuries = injRows.length;
  });

  const logRows: Record<string, unknown>[] = [];
  for (const p of slatePlayers) {
    for (const g of p.gameLogs) {
      logRows.push({
        player_id: p.id,
        game_id: g.gameId,
        game_date: g.date,
        team_id: g.teamId ?? p.teamId,
        opponent_team_id: g.opponentTeamId ?? null,
        is_home: g.isHome ?? null,
        minutes: g.minutes,
        pts: g.pts,
        reb: g.reb,
        ast: g.ast,
        threes: g.threes,
        q1_pts: g.q1Pts ?? null,
        q1_reb: g.q1Reb ?? null,
        q1_ast: g.q1Ast ?? null,
        fga: g.fga ?? null,
        fta: g.fta ?? null,
        turnovers: g.turnovers ?? null,
      });
    }
  }
  await tryTable("player_game_logs", async () => {
    await client.upsert("player_game_logs", logRows, "player_id,game_date,game_id");
    counts.logs = logRows.length;
  });

  await tryTable("slates", async () => {
    await client.upsert(
      "slates",
      [
        {
          slate_date: bundle.slateDate,
          status: bundle.slateStatus ?? "draft",
          game_count: bundle.slate.length,
          last_updated: new Date().toISOString(),
        },
      ],
      "slate_date"
    );
    counts.slates = 1;
  });

  if (bundle.picks?.length) {
    await tryTable("projections", async () => {
      const rows = bundle.picks!
        .filter((l) => isEspnPlayerId(l.playerId) && l.gameId)
        .map((l) => ({
          id: l.id,
          slate_date: bundle.slateDate,
          game_id: l.gameId,
          player_id: l.playerId,
          market: l.market,
          line: l.line,
          model_probability: l.modelProbability ?? null,
          market_probability: l.marketProbability ?? null,
          probability: l.probability,
          probability_matchup_shadow: l.probabilityMatchupShadow ?? null,
          fair_price: l.fairPrice,
          take_at: l.takeAt,
          best_bookie: l.bestBookie ?? null,
          best_price: l.bestPrice ?? null,
          tags: l.tags,
          reasons: l.reasons,
          confluence: l.confluence ?? 0,
          reason_line: l.reasonLine ?? null,
          signals: l.signals ?? {},
          flags: {
            questionable: l.questionable ?? false,
            boards_shared: l.boardsShared ?? false,
          },
        }));
      await client.upsert("projections", rows, "slate_date,player_id,market,line");
      counts.projections = rows.length;
    });
  }

  const syncedPlayerIds = new Set(playerRows.map((p) => p.id));
  const playerByNorm = new Map<string, string>();
  for (const p of bundle.players) {
    if (syncedPlayerIds.has(p.id)) {
      playerByNorm.set(normalizePlayerName(p.name), p.id);
    }
  }
  for (const inj of injuriesDeduped) {
    if (isEspnPlayerId(inj.playerId)) {
      playerByNorm.set(normalizePlayerName(inj.playerName), inj.playerId);
    }
  }
  const gameByPlayer = new Map<string, string>();
  for (const p of slatePlayers) {
    gameByPlayer.set(p.id, p.gameId);
  }
  for (const inj of injuriesDeduped) {
    if (isEspnPlayerId(inj.playerId) && inj.gameId) {
      gameByPlayer.set(inj.playerId, inj.gameId);
    }
  }

  const pullTrigger =
    bundle.pullTrigger ??
    (bundle.cache?.pullSlotsToday?.includes("scheduled_9pm")
      ? "scheduled_9pm"
      : bundle.cache?.pullSlotsToday?.includes("pretip")
        ? "pretip"
        : undefined);

  if (pullTrigger || bundle.cache?.oddsMap) {
    const pulledAt =
      bundle.pulledAt ?? bundle.cache?.lastPulled ?? new Date().toISOString();

    await tryTable("odds_pulls", async () => {
      await client.upsert(
        "odds_pulls",
        [
          {
            slate_date: bundle.slateDate,
            pull_trigger: pullTrigger ?? "scheduled_9pm",
            pulled_at: pulledAt,
            ranking: bundle.ranking,
            credits_used: bundle.creditsUsed ?? null,
            credits_remaining:
              bundle.creditsRemaining ?? bundle.cache?.creditsRemaining ?? null,
            games_pulled: bundle.gamesPulled ?? [],
          },
        ],
        "slate_date,pull_trigger"
      );
      counts.oddsPulls = 1;
    });

    await tryTable("odds_prices", async () => {
      const pullRow = await client.fromSelect<{ id: string }>("odds_pulls", {
        slate_date: bundle.slateDate,
        pull_trigger: pullTrigger ?? "scheduled_9pm",
      });

      let priceRows =
        bundle.oddsPayloads?.length
          ? flattenPayloadPrices(bundle.oddsPayloads, playerByNorm, gameByPlayer)
          : [];
      if (!priceRows.length && bundle.cache?.oddsMap) {
        priceRows = pricesFromOddsMap(
          bundle.cache.oddsMap,
          playerByNorm,
          gameByPlayer
        );
      }
      if (pullRow?.id && priceRows.length) {
        const withPull = dedupeOddsPriceRows(
          priceRows.map((r) => ({
            ...(r as OddsPriceRow),
            pull_id: pullRow.id,
          }))
        );
        await client.upsert(
          "odds_prices",
          withPull as Record<string, unknown>[],
          "pull_id,player_id,market,line,bookie"
        );
        counts.oddsPrices = withPull.length;
      }
    });
  }

  if (bundle.defense?.defense.length) {
    await tryTable("team_defense_vs_position", async () => {
      const rows = bundle.defense!.defense.map((r) => ({
        team_id: r.teamId,
        position_bucket: r.positionBucket,
        window_key: r.window,
        stat: r.stat,
        allowed_per48: r.allowedPer48,
        rank: r.rank,
      }));
      await client.upsert(
        "team_defense_vs_position",
        rows,
        "team_id,position_bucket,window_key,stat"
      );
      counts.defenseRows = rows.length;
    });
    await tryTable("team_pace_ranks", async () => {
      const rows = bundle.defense!.pace.map((r) => ({
        team_id: r.teamId,
        pace_per48: r.pacePer48,
        rank: r.rank,
        window_key: r.window,
      }));
      await client.upsert("team_pace_ranks", rows, "team_id");
      counts.paceRows = rows.length;
    });
  }

  if (bundle.officialCard) {
    const card = bundle.officialCard;
    await tryTable("cards", async () => {
      await client.upsert(
        "cards",
        [
          {
            slate_date: bundle.slateDate,
            is_official: true,
            is_settled: false,
            locked_at: card.lockedAt,
            published_at: card.republishedAt ?? card.publishedAt ?? card.lockedAt,
            bookie: card.bookie,
            what_changed: card.whatChanged ?? [],
            odds_last_pulled: card.oddsLastPulled ?? null,
            not_built: card.notBuilt ?? [],
          },
        ],
        "slate_date"
      );
    });
  }

  return { counts, failed };
}

export async function loadOddsBudgetFromSupabase(
  client: SupabaseUpsertClient,
  monthKey: string
): Promise<{
  monthlyLimit: number;
  resetDay: number;
  pretipPull: boolean;
  creditsRemaining?: number;
  creditsPerGame: number;
} | null> {
  try {
    const row = await client.fromSelect<{
      credits_monthly: number;
      reset_day: number;
      pretip_pull: boolean;
      credits_remaining: number | null;
      last_credits_per_game: number | null;
    }>("odds_budget", { month_key: monthKey });
    if (!row) {
      return {
        monthlyLimit: DEFAULT_ODDS_MONTHLY_LIMIT,
        resetDay: 1,
        pretipPull: false,
        creditsPerGame: 10,
      };
    }
    return {
      monthlyLimit: row.credits_monthly ?? DEFAULT_ODDS_MONTHLY_LIMIT,
      resetDay: row.reset_day ?? 1,
      pretipPull: row.pretip_pull ?? false,
      creditsRemaining: row.credits_remaining ?? undefined,
      creditsPerGame: row.last_credits_per_game ?? 10,
    };
  } catch {
    return {
      monthlyLimit: DEFAULT_ODDS_MONTHLY_LIMIT,
      resetDay: 1,
      pretipPull: false,
      creditsPerGame: 10,
    };
  }
}

export async function upsertOddsBudgetForMonth(
  client: SupabaseUpsertClient,
  monthKey: string,
  opts: {
    monthlyLimit?: number;
    resetDay?: number;
    pretipPull?: boolean;
    creditsRemaining?: number | null;
    creditsPerGame?: number;
  }
): Promise<void> {
  const existing = await loadOddsBudgetFromSupabase(client, monthKey);
  const base = existing ?? {
    monthlyLimit: DEFAULT_ODDS_MONTHLY_LIMIT,
    resetDay: 1,
    pretipPull: false,
    creditsPerGame: 10,
  };
  const row = {
    month_key: monthKey,
    credits_monthly: opts.monthlyLimit ?? base.monthlyLimit,
    credits_remaining:
      opts.creditsRemaining !== undefined
        ? opts.creditsRemaining
        : base.creditsRemaining ?? null,
    reset_day: opts.resetDay ?? base.resetDay,
    pretip_pull: opts.pretipPull ?? base.pretipPull,
    last_credits_per_game: opts.creditsPerGame ?? base.creditsPerGame,
  };
  await client.upsert("odds_budget", [row], "month_key");
}

/** @deprecated use upsertOddsBudgetForMonth */
export async function saveOddsBudgetAfterPull(
  client: SupabaseUpsertClient,
  monthKey: string,
  opts: {
    monthlyLimit: number;
    resetDay: number;
    pretipPull: boolean;
    creditsRemaining?: number;
    creditsPerGame: number;
  }
): Promise<void> {
  try {
    await upsertOddsBudgetForMonth(client, monthKey, opts);
  } catch (e) {
    console.warn(
      "supabase odds_budget update failed:",
      e instanceof Error ? e.message : e
    );
  }
}

export function logSyncCounts(counts: SyncCounts, failed: string[] = []): void {
  const failLabel = failed.length ? failed.join(", ") : "none";
  const skipInj =
    counts.injuriesSkippedInvalidId > 0
      ? `, injuries_skipped_invalid_id ${counts.injuriesSkippedInvalidId}`
      : "";
  console.log(
    `supabase sync: teams ${counts.teams}, players ${counts.players}, games ${counts.games}, ` +
      `injuries ${counts.injuries}, logs ${counts.logs}, slates ${counts.slates}, projections ${counts.projections}, ` +
      `odds_pulls ${counts.oddsPulls}, odds_prices ${counts.oddsPrices}, ` +
      `odds_budget ${counts.oddsBudget}, defense ${counts.defenseRows}, pace ${counts.paceRows}${skipInj} (failed: ${failLabel})`
  );
}

export async function finalizePipelineSupabaseSync(
  rootDir: string,
  bundles: SlateSyncBundle[]
): Promise<void> {
  if (!bundles.length) {
    console.log("supabase sync skipped: no slate bundles this run");
    return;
  }
  const conn = await createSupabaseClient(rootDir);
  if (!conn.client) {
    console.log(`supabase sync skipped: ${conn.skipReason}`);
    return;
  }
  const totals: SyncCounts = {
    teams: 0,
    players: 0,
    games: 0,
    injuries: 0,
    injuriesSkippedInvalidId: 0,
    logs: 0,
    slates: 0,
    projections: 0,
    oddsPulls: 0,
    oddsPrices: 0,
    oddsBudget: 0,
    defenseRows: 0,
    paceRows: 0,
  };
  const allFailed = new Set<string>();
  for (const bundle of bundles) {
    const { counts: c, failed } = await syncRunToSupabase(conn.client, bundle);
    for (const f of failed) allFailed.add(f);
    totals.teams += c.teams;
    totals.players += c.players;
    totals.games += c.games;
    totals.injuries += c.injuries;
    totals.injuriesSkippedInvalidId += c.injuriesSkippedInvalidId;
    totals.logs += c.logs;
    totals.slates += c.slates;
    totals.projections += c.projections;
    totals.oddsPulls += c.oddsPulls;
    totals.oddsPrices += c.oddsPrices;
    totals.oddsBudget += c.oddsBudget;
    totals.defenseRows += c.defenseRows;
    totals.paceRows += c.paceRows;
  }

  const monthKey =
    [...bundles].map((b) => b.slateDate).sort().at(-1)?.slice(0, 7) ??
    new Date().toISOString().slice(0, 7);
  let creditsRemaining: number | null | undefined;
  for (const b of bundles) {
    if (b.creditsRemaining != null) creditsRemaining = b.creditsRemaining;
    else if (b.cache?.creditsRemaining != null) creditsRemaining = b.cache.creditsRemaining;
  }
  try {
    await upsertOddsBudgetForMonth(conn.client, monthKey, {
      creditsRemaining: creditsRemaining ?? null,
    });
    totals.oddsBudget = 1;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`supabase sync: odds_budget failed: ${msg}`);
    allFailed.add("odds_budget");
  }

  logSyncCounts(totals, [...allFailed]);
}

export interface SettleSyncSlate {
  slateDate: string;
  graded: {
    id: string;
    slateDate: string;
    playerId: string;
    gameId: string;
    market: string;
    line: number;
    result: string;
    actualValue: number | null;
    probability: number;
    probabilityMatchupShadow?: number;
    bestPrice?: number;
    bestBookie?: string;
    fairPrice: number;
  }[];
  officialLegs: {
    id: string;
    slateDate: string;
    result: string;
    actualValue: number | null;
    bestBookie?: string;
    bestPrice?: number;
  }[];
  officialBets: {
    slateDate: string;
    betType: string;
    label: string;
    variant?: string;
    result: string;
    profitUnits: number | null;
    stakeUnits: number;
  }[];
}

export interface SettleSyncCounts {
  projections: number;
  cardLegs: number;
  cardBets: number;
  cardsSettled: number;
}

export function loadOfficialCardForSettle(
  rootDir: string,
  slateDate: string
): OfficialCardFile | null {
  const cardPath = path.join(rootDir, "public/data", slateDate, "official-card.json");
  if (!fs.existsSync(cardPath)) return null;
  return JSON.parse(fs.readFileSync(cardPath, "utf8")) as OfficialCardFile;
}

export function buildCardLegUpsertRows(
  card: OfficialCardFile,
  legById: Map<string, { result: string; actualValue: number | null }>,
  betIdByTypeVariant: Map<string, { id: string }>,
  settledAt: string
): Record<string, unknown>[] {
  const snaps = card.legSnapshots ?? {};
  const rows: Record<string, unknown>[] = [];
  for (const multi of card.multis) {
    const variant = multi.variant ?? "";
    const betKey = `${multi.type}:${variant}`;
    const betRow = betIdByTypeVariant.get(betKey);
    if (!betRow?.id) continue;
    multi.legs.forEach((legId, legOrder) => {
      const snap = snaps[legId];
      if (!snap) return;
      const graded = legById.get(legId);
      const result = graded?.result ?? "pending";
      const legTerminal = result !== "pending";
      rows.push({
        card_bet_id: betRow.id,
        leg_order: legOrder,
        player_id: snap.playerId,
        player_name: snap.playerName,
        team_id: snap.team,
        game_id: snap.gameId,
        market: snap.market,
        line: snap.line,
        bookie: snap.publishedBookie,
        price: snap.publishedPrice ?? null,
        fair_price: snap.fairPrice,
        take_at: snap.takeAt,
        probability: snap.probability,
        injury_reason: null,
        result,
        settled_at: legTerminal ? settledAt : null,
        projection_id: legId,
      });
    });
  }
  return rows;
}

export function logSettleSyncCounts(counts: SettleSyncCounts, failed: string[] = []): void {
  const failLabel = failed.length ? failed.join(", ") : "none";
  console.log(
    `supabase settle sync: projections ${counts.projections}, card_legs ${counts.cardLegs}, ` +
      `card_bets ${counts.cardBets}, cards_settled ${counts.cardsSettled} (failed: ${failLabel})`
  );
}

export async function syncSettleToSupabase(
  rootDir: string,
  payload: { slates: SettleSyncSlate[] }
): Promise<void> {
  if (!payload.slates.length) {
    console.log("supabase settle sync skipped: no slates");
    return;
  }
  const conn = await createSupabaseClient(rootDir);
  if (!conn.client) {
    console.log(`supabase settle sync skipped: ${conn.skipReason}`);
    return;
  }
  const client = conn.client;
  const counts: SettleSyncCounts = {
    projections: 0,
    cardLegs: 0,
    cardBets: 0,
    cardsSettled: 0,
  };
  const failed: string[] = [];
  const settledAt = new Date().toISOString();

  for (const slate of payload.slates) {
    try {
      if (slate.graded.length) {
        const rows = slate.graded.map((g) => ({
          id: g.id,
          slate_date: slate.slateDate,
          player_id: g.playerId,
          game_id: g.gameId,
          market: g.market,
          line: g.line,
          result: g.result,
          actual_value: g.actualValue,
          settled_at: settledAt,
          probability_matchup_shadow: g.probabilityMatchupShadow ?? null,
          best_price: g.bestPrice ?? null,
          best_bookie: g.bestBookie ?? null,
          fair_price: g.fairPrice,
          probability: g.probability,
        }));
        await client.upsert("projections", rows, "id");
        counts.projections += rows.length;
      }

      const cardFile = loadOfficialCardForSettle(rootDir, slate.slateDate);
      if (cardFile) {
        await client.upsert(
          "cards",
          [
            {
              slate_date: slate.slateDate,
              is_official: true,
              is_settled: false,
              locked_at: cardFile.lockedAt,
              published_at:
                cardFile.republishedAt ?? cardFile.publishedAt ?? cardFile.lockedAt,
              bookie: cardFile.bookie,
              what_changed: cardFile.whatChanged ?? [],
              odds_last_pulled: cardFile.oddsLastPulled ?? null,
              not_built: cardFile.notBuilt ?? [],
            },
          ],
          "slate_date"
        );
      }

      const cardRow = await client.fromSelect<{ id: string }>("cards", {
        slate_date: slate.slateDate,
      });
      if (cardRow?.id && slate.officialBets.length) {
        const betRows = slate.officialBets.map((b) => ({
          card_id: cardRow.id,
          bet_type: b.betType,
          label: b.label,
          variant: b.variant ?? "",
          status: b.result,
          stake_units: b.stakeUnits,
          profit_units: b.profitUnits,
          return_units:
            b.profitUnits != null && b.stakeUnits
              ? b.stakeUnits + b.profitUnits
              : null,
          settled_at: b.result !== "pending" ? settledAt : null,
        }));
        await client.upsert("card_bets", betRows, "card_id,bet_type,variant");
        counts.cardBets += betRows.length;

        if (cardFile && client.fromSelectMany) {
          const betRowsDb = await client.fromSelectMany<{
            id: string;
            bet_type: string;
            variant: string;
          }>("card_bets", { card_id: cardRow.id });
          const betIdByTypeVariant = new Map(
            betRowsDb.map((b) => [`${b.bet_type}:${b.variant ?? ""}`, b])
          );
          const legById = new Map(slate.officialLegs.map((l) => [l.id, l]));
          const legRows = buildCardLegUpsertRows(
            cardFile,
            legById,
            betIdByTypeVariant,
            settledAt
          );
          if (legRows.length) {
            await client.upsert("card_legs", legRows, "card_bet_id,leg_order");
            counts.cardLegs += legRows.length;
          }
        }

        const allDone = slate.officialBets.every((b) => b.result !== "pending");
        if (allDone) {
          await client.upsert(
            "cards",
            [{ slate_date: slate.slateDate, is_official: true, is_settled: true }],
            "slate_date"
          );
          counts.cardsSettled += 1;
        }
      }

    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      failed.push(`${slate.slateDate}:${msg}`);
    }
  }

  logSettleSyncCounts(counts, failed);
}