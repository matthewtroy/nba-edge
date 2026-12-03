import type { BetScorecard, FairSplitRow, ScorecardTypeRow } from "@lib/bet-scorecard";

function pct(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

function signed(n: number): string {
  const body = `${Math.abs(n).toFixed(2)}u`;
  if (n > 0.004) return `+${body}`;
  if (n < -0.004) return `−${body}`;
  return body;
}

function TypeTable({ rows }: { rows: ScorecardTypeRow[] }) {
  if (!rows.length) {
    return <p className="text-xs text-white/50">No recommended bets in this window.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px] tabular-nums text-left">
        <thead className="text-white/45">
          <tr>
            <th className="font-medium py-1 pr-2">Type</th>
            <th className="font-medium py-1 pr-2">Bets</th>
            <th className="font-medium py-1 pr-2">Wins</th>
            <th className="font-medium py-1 pr-2">Units</th>
            <th className="font-medium py-1 pr-2">P&amp;L</th>
            <th className="font-medium py-1 pr-2">ROI</th>
            <th className="font-medium py-1 pr-2">Mean CLV</th>
            <th className="font-medium py-1 pr-2">Beat close</th>
            <th className="font-medium py-1 pr-2">First scout → close</th>
            <th className="font-medium py-1">Suspect</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type} className="border-t border-white/5 text-white/80">
              <td className="py-1 pr-2 font-medium">{row.type}</td>
              <td className="py-1 pr-2">{row.bets}</td>
              <td className="py-1 pr-2">{row.wins}</td>
              <td className="py-1 pr-2">{row.units.toFixed(2)}</td>
              <td className="py-1 pr-2">{signed(row.pnl)}</td>
              <td className="py-1 pr-2">{pct(row.roi)}</td>
              <td className="py-1 pr-2">{pct(row.meanBetClv)}</td>
              <td className="py-1 pr-2">{pct(row.beatClosePct)}</td>
              <td className="py-1 pr-2">{pct(row.meanFirstScoutToClose)}</td>
              <td className="py-1">
                {row.suspectCloses}
                {row.excludedFromMeans > 0 ? ` · ${row.excludedFromMeans} out of means` : ""}
                {row.earlyCloseFallbacks > 0 ? ` · ${row.earlyCloseFallbacks} early close` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SplitTable({ rows }: { rows: FairSplitRow[] }) {
  return (
    <table className="w-full text-[11px] tabular-nums text-left">
      <thead className="text-white/45">
        <tr>
          <th className="font-medium py-1 pr-2">Side at publish</th>
          <th className="font-medium py-1 pr-2">Legs</th>
          <th className="font-medium py-1 pr-2">Hit rate</th>
          <th className="font-medium py-1 pr-2">Mean CLV</th>
          <th className="font-medium py-1">ROI</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.side} className="border-t border-white/5 text-white/80">
            <td className="py-1 pr-2">{row.side}</td>
            <td className="py-1 pr-2">{row.legs}</td>
            <td className="py-1 pr-2">{pct(row.hitRate)}</td>
            <td className="py-1 pr-2">{pct(row.meanClv)}</td>
            <td className="py-1">{pct(row.roi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BetScorecardSection({ card }: { card: BetScorecard | null | undefined }) {
  return (
    <section className="bg-card rounded-xl p-4 space-y-3" data-testid="bet-scorecard">
      <h2 className="text-sm font-semibold">Bet scorecard</h2>
      {!card ? (
        <p className="text-xs text-white/55">
          No scorecard file on this data copy yet. The written copy is evidence/bet-scorecard.md.
        </p>
      ) : (
        <>
          <p className="text-[11px] text-white/50 leading-snug">{card.note}</p>
          {card.windows.map((window) => (
            <div key={window.id} className="space-y-1">
              <p className="text-[10px] uppercase tracking-wide text-white/45">{window.label}</p>
              <TypeTable rows={window.rows} />
            </div>
          ))}
          <div className="space-y-2 border-t border-white/5 pt-2">
            <p className="text-[10px] uppercase tracking-wide text-white/45">
              Main Play legs vs fair at publish
            </p>
            {card.mainPlayFairSplit.map((split) => (
              <div key={split.window} className="space-y-1">
                <p className="text-[11px] text-white/60">{split.window}</p>
                <SplitTable rows={split.rows} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
