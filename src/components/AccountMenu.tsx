import { useEffect, useRef, useState } from "react";

interface Props {
  email: string;
  onSignOut: () => void;
  onOpenSettings?: () => void;
}

export function AccountMenu({ email, onSignOut, onOpenSettings }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={root} className="relative border-t border-white/[0.06] pt-4 mt-8">
      <button
        type="button"
        className="w-full flex items-center justify-between text-sm text-white/80 py-2"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="truncate">Account</span>
        <span className="text-white/40 text-xs">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div
          className="absolute bottom-full left-0 right-0 mb-2 rounded-card border border-white/[0.08] bg-card shadow-lg p-3 space-y-2 z-20"
          role="menu"
        >
          <p className="text-xs text-white/50 truncate" title={email}>
            {email}
          </p>
          {onOpenSettings ? (
            <button
              type="button"
              role="menuitem"
              className="w-full text-left text-sm text-white/90 py-2 rounded-lg hover:bg-white/[0.06] px-2"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
            >
              Settings & notifications
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="w-full text-left text-sm text-white/90 py-2 rounded-lg hover:bg-white/[0.06] px-2"
            onClick={() => {
              setOpen(false);
              void onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}