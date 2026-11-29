import { useState, type FormEvent } from "react";
import { APP_NAME } from "../config/brand";
import { TermsBody } from "../components/TermsBody";
import type { AuthScreenMode } from "../hooks/useAuth";

type Tab = "sign_in" | "create";

interface Props {
  mode: AuthScreenMode;
  onModeChange: (mode: AuthScreenMode) => void;
  onSignIn: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  onSignUp: (
    email: string,
    password: string,
    accepted: { ageConfirmed: boolean; termsAccepted: boolean }
  ) => Promise<{ ok: boolean; message?: string }>;
  onForgotPassword: (email: string) => Promise<{ ok: boolean; message?: string }>;
  onResetPassword: (password: string) => Promise<{ ok: boolean; message?: string }>;
}

function passwordStrengthHint(password: string): string | null {
  if (!password) return null;
  if (password.length < 8) return "At least 8 characters";
  const classes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;
  if (classes >= 3 && password.length >= 10) return "Strong";
  if (classes >= 2) return "Good";
  return "Fair — add numbers or symbols";
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  testId,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  testId: string;
  autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-wide text-white/45">{label}</span>
      <div className="relative mt-1">
        <input
          id={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-white/[0.12] bg-page px-3 py-3 pr-16 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          data-testid={testId}
        />
        <button
          type="button"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-white/45 hover:text-white/70 px-2 py-1"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide password" : "Show password"}
          data-testid={`${testId}-toggle`}
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </label>
  );
}

export function SignInScreen({
  mode,
  onModeChange,
  onSignIn,
  onSignUp,
  onForgotPassword,
  onResetPassword,
}: Props) {
  const [tab, setTab] = useState<Tab>("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ageOk, setAgeOk] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const strength = tab === "create" ? passwordStrengthHint(password) : null;

  const setActiveTab = (next: Tab) => {
    setTab(next);
    setError(null);
    setSuccess(null);
    onModeChange(next);
  };

  const submitSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result = await onSignIn(email, password);
    setBusy(false);
    if (!result.ok) setError(result.message ?? "Could not sign in.");
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don’t match.");
      return;
    }
    if (!ageOk || !termsOk) {
      setError("Confirm you are 18+ and accept the terms.");
      return;
    }
    setBusy(true);
    const result = await onSignUp(email, password, {
      ageConfirmed: ageOk,
      termsAccepted: termsOk,
    });
    setBusy(false);
    if (result.ok) {
      setSuccess("check_email");
      return;
    }
    setError(result.message ?? "Could not create account.");
  };

  const submitForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result = await onForgotPassword(email);
    setBusy(false);
    if (result.ok) {
      setSuccess("reset_sent");
      return;
    }
    setError(result.message ?? "Could not send reset email.");
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don’t match.");
      return;
    }
    setBusy(true);
    const result = await onResetPassword(password);
    setBusy(false);
    if (result.ok) {
      setResetDone(true);
      setPassword("");
      setConfirmPassword("");
      return;
    }
    setError(result.message ?? "Could not update password.");
  };

  const headline =
    mode === "forgot"
      ? "Forgot password"
      : mode === "reset"
        ? "Choose a new password"
        : tab === "create"
          ? "Create your account"
          : "Welcome back";

  return (
    <div
      className="min-h-full flex flex-col justify-end sm:justify-center px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
      data-testid="sign-in-screen"
    >
      <div className="relative rounded-card border border-white/[0.1] bg-gradient-to-b from-white/[0.08] via-card to-page p-6 shadow-[0_0_64px_rgba(56,189,248,0.12),0_0_120px_rgba(56,189,248,0.06)] overflow-hidden">
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-sky-400/20 blur-3xl"
          aria-hidden
        />

        <div className="relative text-center mb-6">
          <p className="text-2xl font-bold tracking-tight">{APP_NAME}</p>
          <p className="text-sm text-white/60 mt-2 leading-relaxed">{headline}</p>
          {mode === "sign_in" || mode === "create" ? (
            <p className="text-xs text-white/45 mt-2">
              Model-backed picks and SGMs for tonight&apos;s slate.
            </p>
          ) : null}
        </div>

        {success === "check_email" ? (
          <div className="relative text-center space-y-2" data-testid="check-email">
            <p className="text-sm font-semibold text-white/90">Check your email</p>
            <p className="text-sm text-white/60">
              We sent a confirmation link to <span className="text-white/80">{email}</span>. Open it to
              finish setting up your account, then sign in.
            </p>
            <button
              type="button"
              className="text-xs text-sky-400/90 mt-4"
              onClick={() => {
                setSuccess(null);
                setActiveTab("sign_in");
              }}
            >
              Back to sign in
            </button>
          </div>
        ) : success === "reset_sent" ? (
          <div className="relative text-center space-y-2" data-testid="reset-email-sent">
            <p className="text-sm font-semibold text-white/90">Check your email</p>
            <p className="text-sm text-white/60">
              If an account exists for that address, we sent password reset instructions.
            </p>
            <button
              type="button"
              className="text-xs text-sky-400/90 mt-4"
              onClick={() => {
                setSuccess(null);
                onModeChange("sign_in");
              }}
            >
              Back to sign in
            </button>
          </div>
        ) : mode === "reset" ? (
          resetDone ? (
            <div className="relative text-center space-y-3" data-testid="reset-complete">
              <p className="text-sm text-white/80">Password updated. Sign in with your new password.</p>
              <button
                type="button"
                className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-page font-semibold py-3 text-sm"
                onClick={() => onModeChange("sign_in")}
              >
                Sign in
              </button>
            </div>
          ) : (
            <form onSubmit={submitReset} className="relative space-y-4">
              <PasswordField
                id="reset-password"
                label="New password"
                value={password}
                onChange={setPassword}
                testId="reset-password"
                autoComplete="new-password"
              />
              <PasswordField
                id="reset-confirm"
                label="Confirm password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                testId="reset-confirm-password"
                autoComplete="new-password"
              />
              {error ? (
                <p className="text-sm text-red-300/90" role="alert" data-testid="sign-in-error">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-page font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
                data-testid="reset-password-submit"
              >
                {busy ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-page/30 border-t-page" /> : null}
                {busy ? "Saving…" : "Update password"}
              </button>
            </form>
          )
        ) : mode === "forgot" ? (
          <form onSubmit={submitForgot} className="relative space-y-4">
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
                data-testid="forgot-email"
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
              className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-page font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
              data-testid="forgot-submit"
            >
              {busy ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-page/30 border-t-page" /> : null}
              {busy ? "Sending…" : "Send reset link"}
            </button>
            <button
              type="button"
              className="w-full text-xs text-white/45 hover:text-white/65"
              onClick={() => onModeChange("sign_in")}
            >
              Back to sign in
            </button>
          </form>
        ) : (
          <>
            <div
              className="relative flex rounded-xl border border-white/[0.1] bg-page/60 p-1 mb-5"
              role="tablist"
              data-testid="auth-segment"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "sign_in"}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                  tab === "sign_in" ? "bg-white/10 text-white" : "text-white/50"
                }`}
                onClick={() => setActiveTab("sign_in")}
                data-testid="auth-tab-sign-in"
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "create"}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                  tab === "create" ? "bg-white/10 text-white" : "text-white/50"
                }`}
                onClick={() => setActiveTab("create")}
                data-testid="auth-tab-create"
              >
                Create account
              </button>
            </div>

            {tab === "sign_in" ? (
              <form onSubmit={submitSignIn} className="relative space-y-4">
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
                <PasswordField
                  id="sign-in-password"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  testId="sign-in-password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="text-xs text-sky-400/90"
                  onClick={() => onModeChange("forgot")}
                  data-testid="forgot-password-link"
                >
                  Forgot password?
                </button>
                {error ? (
                  <p className="text-sm text-red-300/90" role="alert" data-testid="sign-in-error">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-page font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
                  data-testid="sign-in-submit"
                >
                  {busy ? (
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-page/30 border-t-page" />
                  ) : null}
                  {busy ? "Signing in…" : "Sign in"}
                </button>
              </form>
            ) : (
              <form onSubmit={submitCreate} className="relative space-y-4">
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
                    data-testid="create-email"
                  />
                </label>
                <div>
                  <PasswordField
                    id="create-password"
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    testId="create-password"
                    autoComplete="new-password"
                  />
                  {strength ? (
                    <p className="text-xs text-white/45 mt-1" data-testid="password-strength-hint">
                      {strength}
                    </p>
                  ) : null}
                </div>
                <PasswordField
                  id="create-confirm"
                  label="Confirm password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  testId="create-confirm-password"
                  autoComplete="new-password"
                />
                <div className="space-y-3 rounded-xl border border-white/[0.08] bg-page/40 p-3 text-sm">
                  <label className="flex gap-3 items-start">
                    <input
                      type="checkbox"
                      checked={ageOk}
                      onChange={(e) => setAgeOk(e.target.checked)}
                      className="mt-1"
                      data-testid="create-age-checkbox"
                    />
                    <span>I am 18 years or older.</span>
                  </label>
                  <label className="flex gap-3 items-start">
                    <input
                      type="checkbox"
                      checked={termsOk}
                      onChange={(e) => setTermsOk(e.target.checked)}
                      className="mt-1"
                      data-testid="create-terms-checkbox"
                    />
                    <span>
                      I agree to the{" "}
                      <button
                        type="button"
                        className="text-sky-400 underline underline-offset-2"
                        onClick={() => setShowTerms((v) => !v)}
                      >
                        terms
                      </button>
                      .
                    </span>
                  </label>
                </div>
                {showTerms ? (
                  <div
                    className="rounded-card border border-white/[0.08] bg-page/80 p-4 max-h-[32vh] overflow-y-auto text-sm text-white/75"
                    data-testid="terms-panel"
                  >
                    <TermsBody />
                  </div>
                ) : null}
                {error ? (
                  <p className="text-sm text-red-300/90" role="alert" data-testid="sign-in-error">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-page font-semibold py-3 text-sm transition-colors flex items-center justify-center gap-2"
                  data-testid="create-submit"
                >
                  {busy ? (
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-page/30 border-t-page" />
                  ) : null}
                  {busy ? "Creating…" : "Create account"}
                </button>
              </form>
            )}
          </>
        )}

        <p className="relative text-center text-[11px] text-white/40 mt-6 leading-relaxed">
          18+ only · If gambling is a problem, call{" "}
          <a href="tel:1800858858" className="text-sky-400/80">
            1800 858 858
          </a>{" "}
          ·{" "}
          <a
            href="https://www.gamblinghelponline.org.au/"
            className="text-sky-400/80"
            target="_blank"
            rel="noreferrer"
          >
            gamblinghelponline.org.au
          </a>
        </p>
      </div>
    </div>
  );
}