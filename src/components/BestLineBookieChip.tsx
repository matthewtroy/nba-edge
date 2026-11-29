import { ui } from "../lib/card-type-scale";

export function BestLineBookieChip({ label }: { label: string }) {
  return (
    <span
      data-testid="best-line-bookie-chip"
      className={`${ui.chip} inline-block mt-0.5 px-1.5 py-px text-[9px] text-white/45 !bg-white/[0.05]`}
    >
      {label}
    </span>
  );
}