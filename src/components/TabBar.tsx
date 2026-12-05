type Tab = "today" | "picks" | "games" | "injuries" | "results";

interface Props {
  active: Tab;
  onChange: (t: Tab) => void;
  injuriesUnseenCount?: number;
}

const tabs: { id: Tab; label: string }[] = [
  { id: "today", label: "Home" },
  { id: "picks", label: "Picks" },
  { id: "games", label: "SGMs" },
  { id: "injuries", label: "Injuries" },
  { id: "results", label: "Results" },
];

export function TabBar({ active, onChange, injuriesUnseenCount = 0 }: Props) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-white/10">
      <div className="mx-auto max-w-phone flex">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`flex-1 py-2.5 text-[11px] sm:text-xs font-medium ${
              active === t.id ? "text-white" : "text-white/50"
            }`}
          >
            <span className="relative inline-flex items-center justify-center gap-1">
              {t.label}
              {t.id === "injuries" && injuriesUnseenCount > 0 ? (
                <span
                  className="min-w-[16px] rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white tabular-nums"
                  data-testid="injuries-tab-badge"
                >
                  {injuriesUnseenCount > 9 ? "9+" : injuriesUnseenCount}
                </span>
              ) : null}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}