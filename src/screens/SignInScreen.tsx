import { useState, type FormEvent } from "react";

interface Props {
  onSendLink: (email: string) => Promise<{ ok: boolean; message?: string }>;
  onContinueWithoutAccount?: () => void;
}

export function SignInScreen({ onSendLink, onContinueWithoutAccount }: Props) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result = await onSendLink(email);
    setBusy(false);
    if (result.ok) {
      setSent(true);
      return;
    }
    setError(result.message ?? "Could not send link.");
  };

  return (
    <div className="min-h-full flex flex-col justify-center px-4 py-10" data-testid="sign-in-screen">
      <div className="rounded-card border border-white/[0.1] bg-gradient-to-b from-white/[0.08] via-card to-page p-6 shadow-[0_0_48px_rgba(56,189,248,0.08)]">
        <div className="text-center mb-6">
          <p className="text-2xl font-bold tracking-tight">NBA Edge</p>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">
            Model-backed picks and SGMs for tonight&apos;s slate. Sign in with a magic link — no password.
          </p>
        </div>

        {sent ? (
          <div className="text-center space-y-2" data-testid="check-email">
            <p className="text-sm font-semibold text-white/90">Check your email</p>
            <p className="text-sm text-white/60">
              We sent a sign-in link to <span className="text-white/80">{email}</span>. Open it on this
              device to continue.
            </p>
            <button
              type="button"
              className="text-xs text-sky-400/90 mt-4"
              onClick={() => {
                setSent(false);
                setError(null);
              }}
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="text-xs uppercase tracking-wide text-white/45">Email</span>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-page px-3 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                placeholder="you@example.com"
                data-testid="sign-in-email"
              />
            </label>
            {error ? (
              <p className="text-sm text-red-300/90" role="alert" data-testid="sign-in-error">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-page font-semibold py-3 text-sm transition-colors"
              data-testid="send-magic-link"
            >
              {busy ? "Sending…" : "Send link"}
            </button>
          </form>
        )}

        {onContinueWithoutAccount ? (
          <button
            type="button"
            className="w-full mt-6 text-xs text-white/45 hover:text-white/65"
            onClick={onContinueWithoutAccount}
            data-testid="browse-without-account"
          >
            Browse today&apos;s slate without signing in
          </button>
        ) : null}
      </div>
    </div>
  );
}