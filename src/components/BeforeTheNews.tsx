import type { LikelyAbsence } from "@lib/likely-absences";

export function BeforeTheNews({ rows }: { rows: LikelyAbsence[] }) {
  if (!rows.length) return null;
  return (
    <section className="mb-4 rounded-xl border border-white/15 bg-white/5 p-3" data-testid="before-the-news">
      <h2 className="text-sm font-semibold text-white">Before the news</h2>
      <ul className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.playerId} className="text-xs text-white/80">
            <p className="font-medium text-white">
              {row.playerName} · {row.detail}
            </p>
            {row.beneficiaries.slice(0, 3).map((b) => (
              <p key={b.playerId} className="text-white/60">
                {b.playerName} {b.rung}
                {b.price != null && b.price > 1 ? ` $${b.price.toFixed(2)}` : ""}
                {b.fair != null && b.fair > 1 ? ` · fair $${b.fair.toFixed(2)} if he sits` : ""}
                {b.evidence ? ` · ${b.evidence}` : ""}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
