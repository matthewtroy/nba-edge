import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import {
  buildAngleFirstContext,
  classifyLegAngleFirst,
} from "./angle-first-official.js";
import {
  buildMinutesForecastsForPicks,
  mergeMissedAngleForecasts,
} from "./minutes-forecast-slate.js";
import { positionGroup } from "./minutes-position.js";
import type { RostersFile } from "./rosters-file.js";
import { rosterPlayersForTeam } from "./rosters-file.js";
import { playerMetaFromRosters, teamIdFromSlate } from "./rosters-lookup.js";
import type { MissedAnglesFile } from "./missed-angles.js";
import { isHubPasser } from "./role-adjusted-projection.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";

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

function legRow(
  id: string,
  pass: boolean,
  why: string,
  leg?: PickLeg,
  fc?: { baselineMinutes: number; forecastMinutes: number },
  angleText?: string
): SpotCheckRow {
  return {
    id: leg?.id ?? id,
    pass,
    why,
    baselineMin: fc?.baselineMinutes,
    forecastMin: fc?.forecastMinutes,
    angleText,
  };
}

function absenceFromForecast(
  fc: { reasonChain: string[]; delta: number } | undefined,
  cls: { angles: { kind: string; text: string }[] }
): boolean {
  return (
    cls.angles.some((a) => a.kind === "ABSENCE") ||
    (fc?.reasonChain.some((c) => /out →/i.test(c)) ?? false)
  );
}

function spotQueen(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): SpotCheckRow {
  const leg =
    picks.find((p) => p.playerName === "Derik Queen" && p.market === "reb") ??
    picks.find((p) => p.playerName === "Derik Queen");
  if (!leg) return legRow("queen", false, "no Derik Queen reb leg");
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const delta = fc?.delta ?? 0;
  const absence = absenceFromForecast(fc, cls);
  const ok = absence && delta > 0.3;
  return legRow(
    "queen_reb_zion",
    ok,
    ok
      ? `Derik Queen (Zion out) minutes Δup: ${fc?.baselineMinutes?.toFixed(0)}→${fc?.forecastMinutes?.toFixed(0)} min (Δ+${delta.toFixed(1)})`
      : `Derik Queen want ABSENCE Δup; got Δ=${delta.toFixed(1)}, angles=${cls.angles.map((a) => a.kind).join(",") || "none"}`,
    leg,
    fc,
    cls.angles[0]?.text ?? fc?.reasonChain[0]
  );
}

function spotDetOrlDuren(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): SpotCheckRow {
  const pistonsBig = picks.filter(
    (p) =>
      p.team === "Detroit Pistons" &&
      p.market === "reb" &&
      !/Duren/i.test(p.playerName) &&
      /Reed|Collins|Thompson/i.test(p.playerName)
  );
  const orlBig = picks.filter(
    (p) =>
      /Magic|Orlando/i.test(`${p.team} ${p.opponent}`) &&
      p.market === "reb" &&
      /Carter|Penda/i.test(p.playerName) &&
      !/Wagner/i.test(p.playerName)
  );
  const tryLeg = (leg: PickLeg, label: string): SpotCheckRow | null => {
    const fc = forecasts.get(leg.playerId);
    const cls = classifyLegAngleFirst(leg, ctx);
    const delta = fc?.delta ?? 0;
    const absence = absenceFromForecast(fc, cls);
    const withinCeiling = (fc?.forecastMinutes ?? 99) <= 40;
    if (delta > 0.3 && absence && withinCeiling) {
      return legRow(
        "det_orl_duren",
        true,
        `${label} (${leg.playerName}) minutes Δup + ABSENCE within ceiling: Δ+${delta.toFixed(1)} fc=${fc?.forecastMinutes?.toFixed(0)}`,
        leg,
        fc,
        cls.angles[0]?.text ?? fc?.reasonChain[0]
      );
    }
    return null;
  };
  for (const leg of pistonsBig) {
    const hit = tryLeg(leg, "Pistons big");
    if (hit) return hit;
  }
  for (const leg of orlBig) {
    const hit = tryLeg(leg, "ORL big reb");
    if (hit) return hit;
  }
  const fallback = pistonsBig[0] ?? orlBig[0];
  const fc = fallback ? forecasts.get(fallback.playerId) : undefined;
  return legRow(
    "det_orl_duren",
    false,
  fallback
      ? `Pistons bigs / ORL bigs (not Wagner) want ABSENCE Δup; best ${fallback.playerName} Δ=${fc?.delta?.toFixed(1) ?? "0"}`
      : "no Pistons/ORL big reb legs",
    fallback,
    fc
  );
}

function spotLacBeal(
  picks: PickLeg[],
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): SpotCheckRow {
  const pool = picks.filter(
    (p) =>
      /Clippers|LAC/i.test(p.team) &&
      p.market === "ast" &&
      !/Beal/i.test(p.playerName)
  );
  const leg = pool.find((p) => p.bestPrice != null) ?? pool[0];
  if (!leg) return legRow("lac_beal", false, "no LAC ast leg (excl Beal)");
  const fc = forecasts.get(leg.playerId);
  const delta = fc?.delta ?? 0;
  const ok = Math.abs(delta) < 2;
  return legRow(
    "lac_beal",
    ok,
    ok
      ? `LAC rotation (${leg.playerName}) Beal out baked-in: |Δ|=${Math.abs(delta).toFixed(1)} < 2 min`
      : `LAC want |Δ|<2 with Beal long-term out; ${leg.playerName} Δ=${delta.toFixed(1)}`,
    leg,
    fc
  );
}

function spotNykHart(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>,
  injuries: InjuryEntry[],
  slate: SlateGame[],
  rosters?: RostersFile | null
): SpotCheckRow {
  const hartOut = injuries.some(
    (i) => /Hart/i.test(i.playerName) && /Knicks/i.test(i.teamName) && isOutOrDoubtful(i.status)
  );
  // Hart is rostered G — same-bucket beneficiaries are guards (prior "wings" wording was mis-spec).
  const hartPos =
    playerMetaFromRosters(
      rosters,
      injuries.find((i) => /Hart/i.test(i.playerName))?.playerId ?? "3062679",
      teamIdFromSlate("New York Knicks", picks.find((p) => /Knicks/i.test(p.team))?.gameId ?? "", slate)
    )?.position ?? "G";
  const hartBucket = positionGroup(hartPos);
  const benef = picks.filter((p) => {
    if (!/Knicks|NYK/i.test(p.team) || /Hart/i.test(p.playerName)) return false;
    const pos =
      playerMetaFromRosters(rosters, p.playerId, teamIdFromSlate(p.team, p.gameId, slate))
        ?.position ?? "G";
    return positionGroup(pos) === hartBucket;
  });
  const leg = benef.find((p) => p.bestPrice != null) ?? benef[0];
  if (!leg) return legRow("nyk_hart", false, `no NYK ${hartBucket} leg (excl Hart)`);
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const delta = fc?.delta ?? 0;
  const ok = hartOut
    ? delta > 0.3 || (fc?.reasonChain.some((c) => /Hart|out →/i.test(c)) ?? false)
    : benef.every((p) => Math.abs(forecasts.get(p.playerId)?.delta ?? 0) < 2);
  return legRow(
    "nyk_hart",
    ok,
    ok
      ? hartOut
        ? `NYK ${hartBucket} (${leg.playerName}) Hart out: Δ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`
        : `NYK ${hartBucket}s flat with Hart in: |Δ|<2`
      : `NYK Hart out=${hartOut}; ${hartBucket} ${leg.playerName} Δ=${delta.toFixed(1)}`,
    leg,
    fc,
    cls.angles[0]?.text
  );
}

function spotGrimesReaves(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): SpotCheckRow {
  const leg = picks.find((p) => p.playerName === "Quentin Grimes" && p.market === "ast");
  if (!leg) return legRow("grimes", false, "no Quentin Grimes ast leg");
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const delta = fc?.delta ?? 0;
  const roleAngle = cls.angles.some((a) => a.kind === "ROLE");
  const minutesDown = delta < -0.3;
  const chainReaves = fc?.reasonChain.some((c) => /Reaves|min/i.test(c));
  const ok = minutesDown && (roleAngle || chainReaves || cls.angles.length === 0);
  return legRow(
    "grimes_reaves",
    ok,
    ok
      ? `Quentin Grimes ast ROLE/min Δdown vs Reaves return: Δ${delta.toFixed(1)}`
      : `Grimes want ROLE Δdown; got Δ=${delta.toFixed(1)}, angles=${cls.angles.map((a) => a.kind).join(",") || "none"}`,
    leg,
    fc,
    cls.angles[0]?.text
  );
}

function spotNurkicMissed(
  picks: PickLeg[],
  missed: MissedAnglesFile | null | undefined,
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): SpotCheckRow {
  const legs = picks.filter((p) => /Nurkic|Nurkić/i.test(p.playerName));
  if (legs.length) {
    return legRow("nurkic", false, `${legs.length} Nurkic leg(s) on feed (want missed-angle only)`);
  }
  const entry = missed?.entries?.find((e) => /Nurkic|Nurkić/i.test(e.playerName));
  if (!entry) {
    return legRow("nurkic_not_in_feed", false, "not in feed and no missed-angles entry");
  }
  const fc = forecasts.get(entry.playerId);
  if (!fc) {
    return legRow(
      "nurkic_not_in_feed",
      false,
      "no minutes forecast for Nurkic (need team roster forecast)"
    );
  }
  const logs = logsByPlayer.get(entry.playerId) ?? [];
  const hub = isHubPasser(logs, "C");
  const minsOk = fc.forecastMinutes >= 22 && fc.forecastMinutes <= 26;
  const rampOk =
    fc.situation === "return_ramp" ||
    fc.reasonChain.some((c) => /return ramp/i.test(c));
  const ok = minsOk && hub && rampOk;
  return legRow(
    "nurkic_not_in_feed",
    ok,
    ok
      ? `Nurkic forecast ${fc.baselineMinutes.toFixed(0)}→${fc.forecastMinutes.toFixed(0)} min return_ramp hub_passer`
      : `Nurkic forecast fail: min=${fc.forecastMinutes.toFixed(1)} (want 22–26) ramp=${rampOk} hub=${hub}`,
    undefined,
    fc
  );
}

export function runSpotChecks(input: {
  slateDate: string;
  picks: PickLeg[];
  slate: SlateGame[];
  injuries: InjuryEntry[];
  cache: GameLogCacheFile;
  rosters?: RostersFile | null;
  missedAngles?: MissedAnglesFile | null;
}): SpotCheckResult {
  const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(input.cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const slateGameIds = new Set(input.slate.map((g) => g.id));
  const logsByPlayer = buildPitLogsMap(logsFromCache, input.slateDate, slateGameIds);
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
  mergeMissedAngleForecasts(
    minutesForecasts,
    input.missedAngles,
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
    const danielsPos =
      playerMetaFromRosters(
        input.rosters,
        daniels.playerId,
        teamIdFromSlate(daniels.team, daniels.gameId, input.slate)
      )?.position ?? input.cache[daniels.playerId]?.position ?? "G";
    const danielsBucket = positionGroup(danielsPos);
    const newGuardOut = input.injuries.some((i) => {
      if (!isOutOrDoubtful(i.status) || i.teamName !== daniels.team) return false;
      const pos =
        playerMetaFromRosters(input.rosters, i.playerId, teamIdFromSlate(i.teamName, daniels.gameId, input.slate))
          ?.position ?? input.cache[i.playerId]?.position ?? "G";
      return positionGroup(pos) === danielsBucket && i.playerId !== daniels.playerId;
    });
    const delta = fc?.delta ?? 0;
    const spike = Math.abs(delta) >= 4 && !newGuardOut;
    danielsRow = {
      id: daniels.id,
      pass: !spike,
      why: spike
        ? `Δ=${delta.toFixed(1)} min without new ${danielsBucket} absence`
        : `Δ=${delta.toFixed(1)} min, guard absence backing=${newGuardOut}`,
      baselineMin: fc?.baselineMinutes,
      forecastMin: fc?.forecastMinutes,
    };
  }

  const coward = input.picks.find(
    (p) => p.playerName === "Cedric Coward" && p.market === "reb"
  );
  let cowardRow: SpotCheckRow;
  if (!coward) {
    cowardRow = { id: "coward", pass: false, why: "no Coward reb leg" };
  } else {
    const fc = minutesForecasts.get(coward.playerId);
    const cls = classifyLegAngleFirst(coward, ctx);
    const poolAngle =
      cls.angles.some((a) => /Edey|Boozer|redistribute|pool/i.test(a.text)) ||
      (fc?.reasonChain.some((c) => /Edey|Boozer/i.test(c)) ?? false) ||
      (coward.reasons ?? []).some((r) =>
        /Edey|Boozer|redistribute/i.test(typeof r === "string" ? r : String(r))
      );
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
    queen_reb_zion: spotQueen(input.picks, ctx, minutesForecasts),
    det_orl_duren: spotDetOrlDuren(input.picks, ctx, minutesForecasts),
    lac_beal: spotLacBeal(input.picks, minutesForecasts),
    nyk_hart: spotNykHart(
      input.picks,
      ctx,
      minutesForecasts,
      input.injuries,
      input.slate,
      input.rosters
    ),
    grimes_reaves: spotGrimesReaves(input.picks, ctx, minutesForecasts),
    coward_edey_boozer: cowardRow,
    daniels_no_spurious: danielsRow,
    nurkic_not_in_feed: spotNurkicMissed(
      input.picks,
      input.missedAngles,
      logsByPlayer,
      minutesForecasts
    ),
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