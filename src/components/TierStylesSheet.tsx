import type { LegTier } from "@lib/leg-tier";
import type { PickLeg } from "@lib/types";
import type { LiveLegView } from "@lib/live-leg";
import { MultiLegRow } from "./MultiLegRow";
import { tierCardShellClass } from "@lib/tier-materials";
import type { CardTier } from "@lib/card-tier";
import { CARD_TIER_LABEL } from "@lib/card-tier";
import { ui } from "../lib/card-type-scale";

interface Props {
  open: boolean;
  onClose: () => void;
}

function sampleLeg(tier: LegTier, name: string, id: string): PickLeg {
  return {
    id,
    gameId: "sample",
    team: "LAL",
    opponent: "BOS",
    playerId: id,
    playerName: name,
    headshotUrl: "",
    market: "pts",
    line: 24.5,
    probability: 0.58,
    fairPrice: 1.62,
    takeAt: 1.78,
    legTier: tier,
    tags: [],
    reasons: [],
    starterEligible: true,
  };
}

const SAMPLE_LEG_ROWS: { tier: LegTier; name: string; id: string }[] = [
  { tier: "none", name: "Sam Plain", id: "t-none" },
  { tier: "silver", name: "Alex Silver", id: "t-silver" },
  { tier: "diamond", name: "Jordan Gem", id: "t-diamond" },
  { tier: "radiant", name: "Riley Radiant", id: "t-radiant" },
];

const SAMPLE_LIVE_STATES: {
  tier: LegTier;
  name: string;
  id: string;
  liveView: LiveLegView;
}[] = [
  {
    tier: "radiant",
    name: "Riley Radiant",
    id: "t-radiant-won",
    liveView: { state: "won", line: 24.5, actual: 31, progress: null },
  },
  {
    tier: "diamond",
    name: "Jordan Gem",
    id: "t-diamond-lost",
    liveView: { state: "lost", line: 24.5, actual: 18, progress: null },
  },
];

const SAMPLE_CARDS: CardTier[] = ["silver", "diamond", "radiant"];

export function TierStylesSheet({ open, onClose }: Props) {
  if (!open) return null;

  const injuries: never[] = [];
  const picks = [
    ...SAMPLE_LEG_ROWS.map((s) => sampleLeg(s.tier, s.name, s.id)),
    ...SAMPLE_LIVE_STATES.map((s) => sampleLeg(s.tier, s.name, s.id)),
  ];

  return (
    <div
      className="fixed inset-0 z-[220] pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Tier styles"
      data-testid="tier-styles-sheet"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Close"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 flex justify-center pointer-events-none">
        <div
          className="w-full max-w-phone max-h-[min(92vh,720px)] overflow-y-auto bg-card rounded-t-2xl p-4 pointer-events-auto border-t border-white/10"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold">Tier styles</h2>
            <button type="button" className="text-sm text-white/60 px-2 py-1" onClick={onClose}>
              Done
            </button>
          </div>
          <p className="text-xs text-white/50 mb-4">Sample legs and card borders (admin only).</p>

          <section className={`${ui.card} overflow-hidden !mb-4 !p-0`} data-tier-static>
            <p className="text-xs font-medium text-white/70 px-4 pt-3 pb-1">
              Leg rows (untiered + tiered stack)
            </p>
            <div className={ui.legRowsStack}>
              {SAMPLE_LEG_ROWS.map((s) => (
                <MultiLegRow
                  key={s.id}
                  leg={sampleLeg(s.tier, s.name, s.id)}
                  injuries={injuries}
                  picks={picks}
                  bookie="Ladbrokes"
                  hideGameLine
                  onTap={() => {}}
                />
              ))}
            </div>
          </section>

          <section className={`${ui.card} overflow-hidden !mb-4 !p-0`} data-tier-static>
            <p className="text-xs font-medium text-white/70 px-4 pt-3 pb-1">
              Pre-game tiers (shared lines)
            </p>
            <div className={ui.legRowsStack}>
              {(["silver", "diamond", "radiant"] as const).map((tier, i) => (
                <MultiLegRow
                  key={`stack-${tier}`}
                  leg={sampleLeg(tier, SAMPLE_LEG_ROWS[i + 1].name, `t-stack-${tier}`)}
                  injuries={injuries}
                  picks={picks}
                  bookie="Ladbrokes"
                  hideGameLine
                  onTap={() => {}}
                />
              ))}
            </div>
          </section>

          <section className={`${ui.card} overflow-hidden !mb-4 !p-0`} data-tier-static>
            <p className="text-xs font-medium text-white/70 px-4 pt-3 pb-1">Live states</p>
            <div className={ui.legRowsStack}>
              {SAMPLE_LIVE_STATES.map((s) => (
                <MultiLegRow
                  key={s.id}
                  leg={sampleLeg(s.tier, s.name, s.id)}
                  injuries={injuries}
                  picks={picks}
                  bookie="Ladbrokes"
                  hideGameLine
                  liveView={s.liveView}
                  onTap={() => {}}
                />
              ))}
            </div>
          </section>

          <p className="text-xs font-medium text-white/70 mb-2">Card borders</p>
          <div className="space-y-3">
            {SAMPLE_CARDS.map((tier) => (
              <section
                key={tier}
                className={`relative rounded-card border border-white/[0.06] p-3 ${tierCardShellClass(tier)}`}
                data-card-tier={tier}
                data-tier-static
              >
                <p className="text-sm font-semibold">{CARD_TIER_LABEL[tier]} card</p>
                <p className="text-[11px] text-white/45 mt-0.5">1px border + corner glow</p>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}