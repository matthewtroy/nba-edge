import type { InjuryWhatsNewItem } from "@lib/injuries-whats-new";

const toneClass: Record<InjuryWhatsNewItem["tone"], string> = {
  downgrade: "text-red-300",
  upgrade: "text-emerald-300/90",
  new: "text-amber-200",
  neutral: "text-white/80",
};

interface Props {
  items: InjuryWhatsNewItem[];
  onSelect: (item: InjuryWhatsNewItem) => void;
}

export function InjuriesWhatsNew({ items, onSelect }: Props) {
  if (!items.length) return null;
  return (
    <section className="mb-4 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2.5" data-testid="injuries-whats-new">
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">
        What&apos;s new
      </h2>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={`${item.injuryKey}:${item.atMs}`}>
            <button
              type="button"
              className={`w-full text-left text-sm leading-snug ${toneClass[item.tone]} hover:opacity-90`}
              data-testid="injuries-whats-new-line"
              data-injury-key={item.injuryKey}
              onClick={() => onSelect(item)}
            >
              {item.primaryLine}
            </button>
            {item.beneficiarySubline ? (
              <p className="text-[11px] text-white/45 pl-0.5 mt-0.5 tabular-nums">{item.beneficiarySubline}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}