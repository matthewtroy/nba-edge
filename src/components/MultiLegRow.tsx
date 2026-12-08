import type { CSSProperties } from "react";
import type { InjuryEntry, PickLeg, SlateGame } from "@lib/types";
import type { LiveLegView } from "@lib/live-leg";
import type { LiveGameBoard } from "@lib/live-source";
import { LegProgress } from "./LegProgress";
import { bookieMarketLabel } from "@lib/market-label";
import { legRowBadgeLabels } from "@lib/value-at-bookie";
import { legBookieQuoteView } from "@lib/leg-bookie-quote";
import type { BookiePriceOpts } from "@lib/single-bookie";
import { legGameTipSubtitle } from "@lib/leg-game-label";
import { LegRowMeta } from "./LegRowMeta";
import { legReasonBulletClass, legReasonLineUi } from "../lib/leg-reason-ui";
import { legRowReasonLines, type LegRowReasonOpts } from "@lib/leg-row-reasons";
import type { ReasonAtTipSnapshot } from "@lib/types";
import { reasonsAtTipByLegId } from "@lib/reasons-at-tip";
import { ui } from "../lib/card-type-scale";
import { PlayerAvatar } from "./PlayerAvatar";
import { injuryStatusForPlayer } from "./InjuryStatusBadge";
import { legRowLiveTrackingClass, legTitleShowsLiveDot } from "@lib/live-leg-ui";
import { hasValueAtBookie } from "@lib/value-at-bookie";
import { resolveLegTier } from "./TierStrip";
import { bookieShortDisplayName } from "@lib/bookie-display";
import {
  tierLegGlintDelayStyle,
  tierLegRowAttrs,
  tierLegTitleLineClass,
  legTierGlintSuppressed,
} from "@lib/tier-materials";
import { LegLiveGameStatus } from "./LegLiveGameStatus";
import type { LegSheetOpenContext } from "@lib/leg-sheet-open";
import type { OfficialLegSnapshot } from "@lib/official-card-time";
import type { ClvStoreFile } from "@lib/clv-store";
import { formatPriceVsFair } from "@lib/price-vs-fair";

interface Props {
  leg: PickLeg;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  slate?: SlateGame[];
  bookie: string;
  catalog?: PickLeg[];
  priceOpts?: BookiePriceOpts;
  fairPriceInSlot?: boolean;
  edited?: boolean;
  hideGameLine?: boolean;
  compact?: boolean;
  onSwap?: () => void;
  onReset?: () => void;
  onTap: (leg: PickLeg, ctx?: LegSheetOpenContext) => void;
  liveView?: LiveLegView;
  liveBoard?: LiveGameBoard;
  reasonsAtTip?: ReasonAtTipSnapshot[];
  legReasonInjuryOpts?: LegRowReasonOpts;
  legSnapshot?: OfficialLegSnapshot;
  clvStore?: ClvStoreFile | null;
  lineMovement?: boolean;
}

function LegBadge({ label, danger }: { label: string; danger?: boolean }) {
  return (
    <span className={danger ? ui.badgeDanger : ui.badge}>{label}</span>
  );
}

export function MultiLegRow({
  leg,
  injuries,
  picks,
  slate,
  bookie,
  catalog,
  priceOpts,
  fairPriceInSlot = false,
  edited = false,
  hideGameLine = false,
  compact = false,
  onTap,
  liveView,
  liveBoard,
  reasonsAtTip,
  legReasonInjuryOpts,
  legSnapshot,
  clvStore = null,
  lineMovement = true,
}: Props) {
  const pool = catalog ?? picks;
  const badgeLabels = legRowBadgeLabels(leg, bookie, edited ? ["Edited"] : []);
  const reasonLines = legRowReasonLines(
    leg,
    reasonsAtTipByLegId(reasonsAtTip),
    legReasonInjuryOpts
  );
  const quoteView =
    bookie && !fairPriceInSlot
      ? legBookieQuoteView(leg, bookie, pool, priceOpts)
      : undefined;
  const price = quoteView?.displayPrice;
  const lineShift = quoteView?.lineShift;
  const muted = !fairPriceInSlot && bookie && price == null;
  const subtitle = !hideGameLine && slate ? legGameTipSubtitle(leg, slate) : null;
  const ticks = leg.recentVsLine ?? [];
  const injStatus = injuryStatusForPlayer(injuries, leg.playerId);
  const valueAtBookie = bookie ? hasValueAtBookie(leg, bookie) : false;
  const rowLiveClass = legRowLiveTrackingClass(liveView);
  const legTier = resolveLegTier(leg, bookie);
  const tierRow = tierLegRowAttrs(legTier);
  const titleLineClass = tierLegTitleLineClass(legTier);
  const glintStyle =
    legTier && legTier !== "none" && !legTierGlintSuppressed(liveView)
      ? tierLegGlintDelayStyle(leg.id)
      : undefined;
  const marketLabel =
    lineShift ?? leg.feedLineNote ?? bookieMarketLabel(leg.market, leg.line);
  const slateGame = slate?.find((g) => g.id === leg.gameId);
  const edgeBadge =
    price != null && price > 1 && leg.fairPrice > 1 && !fairPriceInSlot
      ? formatPriceVsFair(price, leg.fairPrice)
      : null;
  return (
    <button
      type="button"
      data-testid="leg-row"
      data-leg-tier={tierRow["data-leg-tier"]}
      onClick={() =>
        onTap(leg, {
          quoteBookie: bookie || undefined,
          catalog: pool,
        })
      }
      className={`relative w-full grid grid-cols-[32px_1fr_76px] gap-2.5 px-4 py-2.5 text-left active:opacity-90 min-h-[44px] ${rowLiveClass}`}
    >
      <span className="inline-flex shrink-0 mt-0.5">
        <PlayerAvatar
          name={leg.playerName}
          playerId={leg.playerId}
          headshotUrl={leg.headshotUrl}
          className="w-8 h-8 rounded-full bg-page object-cover"
        />
      </span>
      <div className="min-w-0 tier-leg-text-col">
        <p className={`${ui.legTitle} break-words flex items-start gap-1.5`}>
          <span
            className={`min-w-0 flex-1 ${titleLineClass}`}
            style={glintStyle as CSSProperties | undefined}
          >
            {leg.playerName} {marketLabel}
          </span>
          {legTitleShowsLiveDot(liveView) && (
            <span
              className="leg-title-live-dot inline-block w-1.5 h-1.5 rounded-full bg-sky-400 mt-1 shrink-0"
              data-testid="leg-title-live-dot"
              aria-hidden
            />
          )}
        </p>
        {subtitle && (
          <p className="text-[11px] text-white/40 theme-adaptive-muted truncate">
            {subtitle}
          </p>
        )}
        {reasonLines.length > 0 && (
          <ul className="mt-1 space-y-px">
            {reasonLines.map((r) => {
              const reasonUi = legReasonLineUi(r.text);
              return (
                <li key={r.text} className="flex gap-2 items-start">
                  <span
                    className={`mt-[5px] w-1.5 h-1.5 rounded-full shrink-0 ${legReasonBulletClass(reasonUi.tone)}`}
                    aria-hidden
                  />
                  <span className={reasonUi.className}>
                    {reasonUi.prefix}
                    {r.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <LegRowMeta ticks={ticks} injuryStatus={injStatus}>
          {badgeLabels.map((t) => (
            <LegBadge
              key={t}
              label={t}
              danger={t === "Blowout risk"}
            />
          ))}
        </LegRowMeta>
        <LegProgress
          view={liveView}
          valueAtBookie={valueAtBookie}
          className="mt-1.5 w-full"
        />
        {compact && null}
      </div>
      <div className="text-right w-[76px] shrink-0">
        {fairPriceInSlot ? (
          <p className={`${ui.legPrice} text-white/50`}>
            ${leg.fairPrice.toFixed(2)}
          </p>
        ) : (
          <>
            {price != null ? (
              <p
                className={`${ui.legPrice} ${muted ? "!text-white/35" : ""}`}
              >
                ${price.toFixed(2)}
              </p>
            ) : bookie ? (
              <p className="text-[11px] text-white/40">
                not at {bookieShortDisplayName(bookie)}
              </p>
            ) : null}
            {edgeBadge ? (
              <p className="text-[10px] font-medium tabular-nums text-white/55 mt-0.5" data-testid="leg-edge-badge">
                {edgeBadge}
              </p>
            ) : null}
          </>
        )}
        <LegLiveGameStatus
          board={liveBoard}
          slateGame={slateGame}
          liveView={liveView}
          className="mt-0.5"
        />
      </div>
    </button>
  );
}