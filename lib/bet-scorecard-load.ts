import fs from "fs";
import path from "path";
import type { MultiBet } from "./types.js";
import type { OfficialCardFile, OfficialLegSnapshot } from "./official-card-time.js";
import type { ScoutLegPricePoint, ScoutPriceTrackFile } from "./scout-price-track.js";
import type { ClvStoreFile } from "./clv-store-ui.js";
import { officialStakeUnits } from "./pricing-config.js";
import type { ResultsSlice } from "./results-types.js";
import {
  alertScorecardBet,
  rampScorecardBet,
  r1RateScorecardBet,
  type ScorecardBet,
  type ScorecardLeg,
  type ScorecardLegResult,
} from "./bet-scorecard.js";
import type { BreakingAngle } from "./breaking-angles.js";
import { slateOnOfficialRecord } from "./record-start-slate.js";

const DATE_DIR = /^\d{4}-\d{2}-\d{2}$/;

function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function asResult(value: string | undefined): ScorecardLegResult {
  if (value === "won" || value === "hit") return "won";
  if (value === "lost" || value === "miss") return "lost";
  if (value === "void") return "void";
  return "pending";
}

function point(price?: number, at?: string): { price: number; at?: string } | undefined {
  if (price == null || !(price > 1)) return undefined;
  return at ? { price, at } : { price };
}

function legFromSnapshot(
  id: string,
  snap: OfficialLegSnapshot | undefined,
  track: ScoutLegPricePoint | undefined,
  clv: ClvStoreFile["legs"][string] | undefined,
  result: ScorecardLegResult,
  bookie: string
): ScorecardLeg {
  const second =
    point(track?.secondScoutPrice, track?.secondScoutAt) ??
    (track?.lastScoutAt && track.lastScoutAt !== track?.firstScoutAt
      ? point(track?.lastScoutPrice, track?.lastScoutAt)
      : undefined);
  const publish =
    snap?.publishedPrice ??
    (bookie && snap?.bookiePrices ? snap.bookiePrices[bookie] : undefined) ??
    track?.publishPrice ??
    0;
  const finalClose =
    point(track?.finalClosePrice, track?.finalCloseAt) ??
    (clv?.closeSource === "final" ? point(clv.closingPrice, clv.closingAt) : undefined) ??
    point(snap?.closingPrice, snap?.closingAt);
  const earlyClose =
    point(track?.earlyClosePrice, track?.earlyCloseAt) ??
    (clv?.closeSource === "early" ? point(clv.closingPrice, clv.closingAt) : undefined) ??
    (finalClose ? undefined : point(snap?.laterPrice, snap?.laterAt));
  return {
    id,
    playerName: snap?.playerName ?? id,
    market: snap?.market ?? "",
    line: snap?.line ?? 0,
    fairAtPublish: snap?.fairPrice ?? 0,
    publishPrice: publish,
    ...(point(track?.firstScoutPrice, track?.firstScoutAt)
      ? { firstScout: point(track?.firstScoutPrice, track?.firstScoutAt) }
      : {}),
    ...(second ? { secondScout: second } : {}),
    ...(track?.publishAt ? { publishAt: track.publishAt } : {}),
    ...(earlyClose ? { earlyClose } : {}),
    ...(finalClose ? { finalClose } : {}),
    ...(track?.otherBookieClosePrices?.length
      ? { otherBookieClosePrices: track.otherBookieClosePrices }
      : {}),
    ...(track?.closeLine != null ? { closeLine: track.closeLine } : {}),
    result,
  };
}

function multisFromUnknown(raw: unknown): MultiBet[] {
  if (Array.isArray(raw)) return raw as MultiBet[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { bets?: unknown }).bets)) {
    return (raw as { bets: MultiBet[] }).bets;
  }
  if (raw && typeof raw === "object" && Array.isArray((raw as { multis?: unknown }).multis)) {
    return (raw as { multis: MultiBet[] }).multis;
  }
  return [];
}

function betsFromCard(
  slateDate: string,
  card: OfficialCardFile,
  source: "official" | "draft",
  track: ScoutPriceTrackFile | null,
  clv: ClvStoreFile | null,
  results: ResultsSlice | null
): ScorecardBet[] {
  const snaps = card.legSnapshots ?? {};
  const legResult = new Map<string, ScorecardLegResult>();
  for (const leg of results?.official.legs ?? []) {
    if (leg.slateDate === slateDate || !leg.slateDate) legResult.set(leg.id, asResult(leg.result));
  }
  const settledByLegs = new Map<string, ResultsSlice["official"]["bets"][number]>();
  for (const bet of results?.official.bets ?? []) {
    if (bet.slateDate !== slateDate) continue;
    settledByLegs.set([...bet.legIds].sort().join("|"), bet);
  }
  const multis = (card.multis ?? []).filter(
    (multi) => slateOnOfficialRecord(slateDate) || multi.type === "mainPlay"
  );
  return multis.map((multi) => {
    const bookie = multi.bestBookie ?? multi.buildBookie ?? "";
    const shown = multi.bestBookieTotal ?? multi.combinedBestPrice ?? 0;
    const legs = multi.legs.map((id) =>
      legFromSnapshot(
        id,
        snaps[id],
        track?.legs[id],
        clv?.legs[id],
        legResult.get(id) ?? "pending",
        bookie
      )
    );
    const stake =
      multi.stakeUnits ??
      officialStakeUnits(
        multi.type as Parameters<typeof officialStakeUnits>[0],
        shown > 1 ? shown : undefined
      );
    const settled = settledByLegs.get([...multi.legs].sort().join("|"));
    return {
      slateDate,
      source,
      type: multi.type,
      label: multi.label,
      bookie,
      stake: settled?.stakeUnits ?? stake,
      shownPrice: shown,
      legs,
      ...(settled
        ? {
            settled: {
              result: asResult(settled.result),
              profitUnits: settled.profitUnits,
              stakeUnits: settled.stakeUnits,
            },
          }
        : {}),
    };
  });
}

/** Official card when published, otherwise the latest draft or multis.json labelled draft. */
export function loadScorecardBets(dataRoot: string): ScorecardBet[] {
  if (!fs.existsSync(dataRoot)) return [];
  const clv = readJson<ClvStoreFile>(path.join(dataRoot, "clv-legs.json"));
  const rootResults = readJson<ResultsSlice>(path.join(dataRoot, "results.json"));
  const dates = fs
    .readdirSync(dataRoot)
    .filter((name) => DATE_DIR.test(name))
    .sort();
  const bets: ScorecardBet[] = [];
  for (const slateDate of dates) {
    const dir = path.join(dataRoot, slateDate);
    const official = readJson<OfficialCardFile>(path.join(dir, "official-card.json"));
    const draft = readJson<OfficialCardFile>(path.join(dir, "draft-card.json"));
    const multisRaw = readJson<unknown>(path.join(dir, "multis.json"));
    const track = readJson<ScoutPriceTrackFile>(path.join(dir, "scout-price-track.json"));
    const slateResults =
      readJson<ResultsSlice>(path.join(dir, "results.json")) ?? rootResults;
    if (official?.multis?.length) {
      bets.push(
        ...betsFromCard(official.slateDate || slateDate, official, "official", track, clv, slateResults)
      );
    } else if (draft?.multis?.length) {
      bets.push(
        ...betsFromCard(draft.slateDate || slateDate, draft, "draft", track, clv, slateResults)
      );
    } else {
      const multis = multisFromUnknown(multisRaw);
      if (multis.length) {
        const synthetic: OfficialCardFile = {
          lockedAt: "",
          slateDate,
          bookie: "",
          multis,
          notBuilt: [],
          whatChanged: [],
          injuries: [],
        };
        bets.push(...betsFromCard(slateDate, synthetic, "draft", track, clv, slateResults));
      }
    }
    if (!slateOnOfficialRecord(slateDate)) continue;
    const angles = readJson<BreakingAngle[]>(path.join(dir, "breaking-angles.json")) ?? [];
    for (const angle of angles) {
      bets.push(
        alertScorecardBet({
          slateDate,
          playerName: angle.beneficiary,
          market: angle.market,
          line: angle.line,
          bookie: angle.bookie,
          alertPrice: angle.price,
          fair: angle.fair,
          at: angle.at,
        })
      );
    }
    const ramps =
      readJson<{ playerName: string; sentence: string; market: string; line: number; bookie: string; price: number; fair: number }[]>(
        path.join(dir, "ramp-angles.json")
      ) ?? [];
    for (const ramp of ramps) {
      bets.push(rampScorecardBet({ slateDate, ...ramp }));
    }
    const rates =
      readJson<{ playerName: string; sentence: string; market: string; line: number; bookie: string; price: number; fair: number }[]>(
        path.join(dir, "r1-rate-angles.json")
      ) ?? [];
    for (const rate of rates) {
      bets.push(r1RateScorecardBet({ slateDate, ...rate }));
    }
  }
  return bets;
}
