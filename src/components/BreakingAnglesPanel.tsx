import type { BreakingAngle } from "@lib/breaking-angles";

function sydneyTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(t));
}

export function BreakingAnglesPanel({ angles }: { angles: BreakingAngle[] }) {
  if (!angles.length) return null;
  return (
    <section className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3" data-testid="breaking-angles">
      <h2 className="text-sm font-semibold text-amber-100">Breaking angles</h2>
      <ul className="mt-2 space-y-2">
        {angles.slice(0, 8).map((row) => (
          <li key={`${row.beneficiaryId}-${row.market}-${row.line}-${row.at}`} className="text-xs text-white/85">
            <p className="font-medium text-white">
              {sydneyTime(row.at)} · {row.absence}
            </p>
            <p>
              {row.beneficiary} {row.rung} · {row.bookie} ${row.price.toFixed(2)} · fair $
              {row.fair.toFixed(2)}
            </p>
            <p className="text-white/55">{row.evidence}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
