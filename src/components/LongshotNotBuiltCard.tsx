interface Props {
  reason: string;
}

/** Shown when Longshots are enabled but no longshot multi was published. */
export function LongshotNotBuiltCard({ reason }: Props) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 mb-3">
      <div className="text-sm font-medium text-white/90">Longshot</div>
      <p className="mt-1 text-sm text-white/65 leading-snug">{reason}</p>
    </div>
  );
}