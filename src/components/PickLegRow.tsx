import type { CSSProperties } from "react";
import type { InjuryEntry, PickLeg, SlateGame } from "@lib/types";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import type { LiveLegView } from "@lib/live-leg";
import type { LiveGameBoard } from "@lib/live-source";
import { LegProgress } from "./LegProgress";
import { injuryStatusForPlayer } from "./InjuryStatusBadge";
import { LegRowMeta } from "./LegRowMeta";
import { bookieMarketLabel } from "@lib/market-label";
import { legRowBadgeLabels } from "@lib/value-at-bookie";
import { legRuleChipFromLeg } from "@lib/leg-display";
import { legPriceAtBookie } from "@lib/single-bookie";
import { legGameTipSubtitle } from "@lib/leg-game-label";
import { legReasonLineUi } from "../lib/leg-reason-ui";
import { legRowReasonLines } from "@lib/leg-row-reasons";
import type { ReasonAtTipSnapshot } from "@lib/types";
import { reasonsAtTipByLegId } from "@lib/reasons-at-tip";
import { legRowLiveTrackingClass, legTitleShowsLiveDot } from "@lib/live-leg-ui";
import { hasValueAtBookie } from "@lib/value-at-bookie";
import { ui } from "../lib/card-type-scale";
import { PRICES_PENDING_LABEL } from "@lib/slate-odds-ui";
import { PlayerAvatar } from "./PlayerAvatar";
import { resolveLegTier } from "./TierStrip";
import {
  tierLegGlintDelayStyle,
  tierLegRowAttrs,
  tierLegTitleLineClass,
  legTierGlintSuppressed,
} from "@lib/tier-materials";
import { formatBestLineForPicks } from "@lib/best-line-bookie";
import { BestLineBookieChip } from "./BestLineBookieChip";
import { LegLiveGameStatus } from "./LegLiveGameStatus";
import { PriceVsFairLine } from "./PriceVsFairLine";

interface Props {
  leg: PickLeg;
  injuries: InjuryEntry[];
  slate?: SlateGame[];
  myBookie: string;
  onTap: LegTapHandler;
  liveView?: LiveLegView;
  liveBoard?: LiveGameBoard;
  trackPlaceholder?: boolean;
  reasonsAtTip?: ReasonAtTipSnapshot[];
  /** Slate built before its odds pull: model fair/probability only. */
  pricesPending?: boolean;
  hideRuleChip?: boolean;
}

function LegBadge({
  label,
  danger,
  muted,
}: {
  label: string;
  danger?: boolean;
  muted?: boolean;
}) {
  const className = danger
    ? ui.badgeDanger
    : muted
      ? `${ui.badge} !text-white/35 !border-white/10`
      : ui.badge;
  return <span className={className}>{label}</span>;
}

export function PickLegRow({
  leg,
  injuries,
  slate,
  myBookie,
  onTap,
  liveView,
  liveBoard,
  trackPlaceholder = false,
  reasonsAtTip,
  pricesPending = false,
  hideRuleChip = false,
}: Props) {
  const badgeLabels = legRowBadgeLabels(leg, myBookie);
  const ruleChip = legRuleChipFromLeg(leg);
  const reasonLines = legRowReasonLines(leg, reasonsAtTipByLegId(reasonsAtTip));
  const price = legPriceAtBookie(leg, myBookie);
  const subtitle = slate ? legGameTipSubtitle(leg, slate) : null;
  const ticks = leg.recentVsLine ?? [];
  const injStatus = injuryStatusForPlayer(injuries, leg.playerId);
  const valueAtBookie = hasValueAtBookie(leg, myBookie);
  const rowLiveClass = legRowLiveTrackingClass(liveView);
  const legTier = resolveLegTier(leg, myBookie);
  const tierRow = tierLegRowAttrs(legTier);
  const titleLineClass = tierLegTitleLineClass(legTier);
  const glintStyle =
    legTier && legTier !== "none" && !legTierGlintSuppressed(liveView)
      ? tierLegGlintDelayStyle(leg.id)
      : undefined;
  const marketLabel = leg.feedLineNote
    ? leg.feedLineNote
    : bookieMarketLabel(leg.market, leg.line);
  const bestPriceLine = !pricesPending ? formatBestLineForPicks(leg) : null;
  const slateGame = slate?.find((g) => g.id === leg.gameId);

  return (
    <button
      type="button"
      data-testid="pick-leg-row"
      data-leg-tier={tierRow["data-leg-tier"]}
      onClick={() => onTap(leg)}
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
        {ruleChip && !hideRuleChip && !/^Playbook R\d/i.test(ruleChip) ? (
          <p
            className="mt-1 text-[11px] text-white/45 theme-adaptive-muted"
            data-testid="leg-rule-chip"
          >
            {ruleChip}
          </p>
        ) : null}
        {leg.tags?.includes("R1-ramp") ? (
          <p className="mt-1 text-xs text-amber-200/90" data-testid="minutes-ramp">
            {leg.reasons.find((r) => r.text.startsWith("Minutes ramp:"))?.text ??
              (leg.reasonLine?.includes("Minutes ramp:") ? leg.reasonLine : "Minutes ramp")}
          </p>
        ) : null}
        {reasonLines.length > 0 && (
          <div className="mt-1 space-y-px">
            {reasonLines.map((r) => {
              const reasonUi =
                "roleRisk" in r && r.roleRisk
                  ? legReasonLineUi(r.text)
                  : r.injury
                    ? legReasonLineUi(r.text)
                    : {
                        className:
                          "text-xs text-white/50 font-normal leading-snug break-words",
                        prefix: "",
                      };
              return (
                <p key={r.text} className={reasonUi.className}>
                  {reasonUi.prefix}
                  {r.text}
                </p>
              );
            })}
          </div>
        )}
        {!pricesPending ? <PriceVsFairLine price={price ?? leg.bestPrice} fair={leg.fairPrice} /> : null}
        <LegRowMeta ticks={ticks} injuryStatus={injStatus}>
          {badgeLabels.map((t) => (
            <LegBadge
              key={t}
              label={t}
              danger={t === "Blowout risk"}
              muted={t === "Price only"}
            />
          ))}
        </LegRowMeta>
        <LegProgress
          view={liveView}
          valueAtBookie={valueAtBookie}
          showTrackPlaceholder={trackPlaceholder}
          className="mt-1.5 w-full"
        />
      </div>
      <div className="text-right w-[76px] shrink-0">
        {pricesPending ? (
          <p className="text-[11px] font-medium text-white/55 theme-adaptive-muted" data-testid="leg-prices-pending">
            {PRICES_PENDING_LABEL}
          </p>
        ) : price != null && price > 1 ? (
          <p className={ui.legPrice}>${price.toFixed(2)}</p>
        ) : leg.bestPrice != null && leg.bestPrice > 1 ? (
          <p className={`${ui.legPrice} !text-white/55`}>
            ${leg.bestPrice.toFixed(2)}
          </p>
        ) : (
          <p className="text-[11px] text-white/40">—</p>
        )}
        <p className={ui.legFair}>Fair {leg.fairPrice.toFixed(2)}</p>
        {bestPriceLine ? <BestLineBookieChip label={bestPriceLine} /> : null}
        {pricesPending && (
          <p className={ui.legFair} data-testid="leg-model-prob">
            {Math.round(leg.probability * 100)}%
          </p>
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