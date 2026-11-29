import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import {
  buildAngleFirstContext,
  classifyLegAngleFirst,
} from "./angle-first-official.js";
import { buildMinutesForecastsForPicks } from "./minutes-forecast-slate.js";
import type { RostersFile } from "./rosters-file.js";
import { rosterPlayersForTeam } from "./rosters-file.js";
import { teamIdFromSlate } from "./rosters-lookup.js";

export type SpotCheckRow = {
  id: string;
  pass: boolean;
  why: string;
  baselineMin?: number;
  forecastMin?: number;
  angleText?: string;
};

export type SpotCheckResult = {
  slateDate: string;
  ranAt: string;
  checks: Record<string, SpotCheckRow>;
  passCount: number;
  failCount: number;
};

function spotForecastCheck(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>,
  playerName: string | RegExp | undefined,
  market: string,
  wantKind: "ABSENCE" | "ROLE",
  teamFilter?: RegExp,
  wantDelta?: "up" | "down"
): SpotCheckRow {
  const pool = picks.filter((p) => {
    if (p.market !== market) return false;
    if (playerName instanceof RegExp) {
      if (!playerName.test(p.playerName)) return false;
    } else if (playerName && p.playerName !== playerName) return false;
    if (teamFilter && !teamFilter.test(`${p.team} ${p.opponent} ${p.playerName}`)) return false;
    return true;
  });
  if (!pool.length) {
    return {
      id: "",
      pass: false,
      why: `no ${market} leg for ${String(playerName ?? "player")}`,
    };
  }
  const leg = pool.find((p) => p.bestPrice != null && p.bestPrice > 1) ?? pool[0]!;
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const kindHit = cls.angles.some((a) => a.kind === wantKind);
  const delta = fc?.delta ?? 0;
  const deltaOk =
    wantDelta === "up" ? delta > 0.3 : wantDelta === "down" ? delta < -0.3 : true;
  const hit = kindHit && deltaOk;
  const angleText = cls.angles[0]?.text;
  return {
    id: leg.id,
    pass: hit,
    why: hit
      ? `${leg.playerName}: ${fc?.baselineMinutes?.toFixed(0) ?? "?"}→${fc?.forecastMinutes?.toFixed(0) ?? "?"} min (Δ${delta >= 0 ? "+" : ""}${delta.toFixed(1)})`
      : `want ${wantKind}${wantDelta ? ` Δ${wantDelta}` : ""}; got Δ=${delta.toFixed(1)}, angles=${cls.angles.map((a) => a.kind).join(",") || "none"}`,
    baselineMin: fc?.baselineMinutes,
    forecastMin: fc?.forecastMinutes,
    angleText,
  };
}

export function runSpotChecks(input: {
  slateDate: string;
  picks: PickLeg[];
  slate: SlateGame[];
  injuries: InjuryEntry[];
  cache: GameLogCacheFile;
  rosters?: RostersFile | null;
}): SpotCheckResult {
  const logsByPlayer = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(input.cache)) {
    if (row?.logs?.length) logsByPlayer.set(id, row.logs);
  }
  const playerMeta = new Map<string, { position?: string; defendingTeamId?: string }>();
  for (const p of input.picks) {
    const game = input.slate.find((g) => g.id === p.gameId);
    const home = game?.homeTeam === p.team;
    const roster = input.rosters
      ? rosterPlayersForTeam(
          input.rosters,
          teamIdFromSlate(p.team, p.gameId, input.slate) ?? ""
        ).find((r) => r.playerId === p.playerId)
      : undefined;
    playerMeta.set(p.playerId, {
      position: roster?.position ?? input.cache[p.playerId]?.position,
      defendingTeamId: home ? game?.awayTeamId : game?.homeTeamId,
    });
  }

  const minutesForecasts = buildMinutesForecastsForPicks(
    input.picks,
    input.injuries,
    logsByPlayer,
    { cache: input.cache, slate: input.slate, rosters: input.rosters ?? undefined }
  );
  const ctx = buildAngleFirstContext({
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer,
    playerMeta,
    minutesForecasts,
  });

  const daniels = input.picks.find(
    (p) => p.playerName === "Dyson Daniels" && p.market === "reb" && p.line === 10
  );
  let danielsRow: SpotCheckRow;
  if (!daniels) {
    danielsRow = { id: "daniels", pass: true, why: "no Daniels 10+ reb leg" };
  } else {
    const fc = minutesForecasts.get(daniels.playerId);
    const cls = classifyLegAngleFirst(daniels, ctx);
    const spurious = cls.angles.some((a) => a.kind === "ABSENCE");
    danielsRow = {
      id: daniels.id,
      pass: !spurious && Math.abs(fc?.delta ?? 0) < 4,
      why: `Δ=${fc?.delta?.toFixed(1) ?? "0"} min`,
      baselineMin: fc?.baselineMinutes,
      forecastMin: fc?.forecastMinutes,
    };
  }

  const nurkicLegs = input.picks.filter((p) => /Nurkic|Nurkić/i.test(p.playerName));
  const nurkicRow: SpotCheckRow =
    nurkicLegs.length === 0
      ? { id: "nurkic", pass: true, why: "not in feed" }
      : { id: nurkicLegs[0]!.id, pass: false, why: `${nurkicLegs.length} Nurkic leg(s) on slate` };

  const coward = input.picks.find(
    (p) => p.playerName === "Cedric Coward" && p.market === "reb"
  );
  let cowardRow: SpotCheckRow;
  if (!coward) {
    cowardRow = { id: "coward", pass: false, why: "no Coward reb leg" };
  } else {
    const fc = minutesForecasts.get(coward.playerId);
    const cls = classifyLegAngleFirst(coward, ctx);
    const poolAngle = cls.angles.some((a) => /Edey|Boozer|redistribute/i.test(a.text));
    const deltaOk = (fc?.delta ?? 0) > 0.3;
    cowardRow = {
      id: coward.id,
      pass: poolAngle && deltaOk,
      why: `pool=${poolAngle} Δ=${fc?.delta?.toFixed(1)} p=${(coward.probability ?? 0).toFixed(2)} reb line ${coward.line}`,
      baselineMin: fc?.baselineMinutes,
      forecastMin: fc?.forecastMinutes,
      angleText: cls.angles[0]?.text,
    };
  }

  const checks: Record<string, SpotCheckRow> = {
    queen_reb_zion: {
      ...spotForecastCheck(
        input.picks,
        ctx,
        minutesForecasts,
        "Derik Queen",
        "reb",
        "ABSENCE",
        undefined,
        "up"
      ),
      id: "queen_reb_zion",
    },
    det_orl_duren: {
      ...spotForecastCheck(
        input.picks,
        ctx,
        minutesForecasts,
        undefined,
        "reb",
        "ABSENCE",
        /Duren|DET|ORL|Magic|Pistons/i,
        "up"
      ),
      id: "det_orl_duren",
    },
    lac_beal: {
      ...spotForecastCheck(
        input.picks,
        ctx,
        minutesForecasts,
        undefined,
        "ast",
        "ABSENCE",
        /Beal|Clippers|LAC/i,
        "up"
      ),
      id: "lac_beal",
    },
    nyk_hart: {
      ...spotForecastCheck(
        input.picks,
        ctx,
        minutesForecasts,
        undefined,
        "pts",
        "ABSENCE",
        /Hart|Knicks|NYK/i,
        "up"
      ),
      id: "nyk_hart",
    },
    grimes_reaves: {
      ...spotForecastCheck(
        input.picks,
        ctx,
        minutesForecasts,
        "Quentin Grimes",
        "ast",
        "ROLE",
        /Grimes|76ers|Philly/i,
        "down"
      ),
      id: "grimes_reaves",
    },
    coward_edey_boozer: cowardRow,
    daniels_no_spurious: danielsRow,
    nurkic_not_in_feed: nurkicRow,
  };

  let passCount = 0;
  let failCount = 0;
  for (const row of Object.values(checks)) {
    if (row.pass) passCount += 1;
    else failCount += 1;
  }

  return {
    slateDate: input.slateDate,
    ranAt: new Date().toISOString(),
    checks,
    passCount,
    failCount,
  };
}

export function formatSpotCheckLines(result: SpotCheckResult): string[] {
  const lines: string[] = [];
  for (const [key, row] of Object.entries(result.checks)) {
    const mins =
      row.baselineMin != null && row.forecastMin != null
        ? ` [${row.baselineMin.toFixed(0)}→${row.forecastMin.toFixed(0)} min]`
        : "";
    lines.push(
      `${row.pass ? "PASS" : "FAIL"} ${key}${mins} — ${row.why}${row.angleText ? ` · ${row.angleText.slice(0, 50)}` : ""}`
    );
  }
  return lines;
}