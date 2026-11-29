import { useState } from "react";
import { TermsBody } from "../components/TermsBody";
import { APP_NAME } from "../config/brand";

interface Props {
  onComplete: () => Promise<{ ok: boolean; message?: string }>;
}

export function OnboardingScreen({ onComplete }: Props) {
  const [ageOk, setAgeOk] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canContinue = ageOk && termsOk;

  return (
    <div className="min-h-full px-4 py-8" data-testid="onboarding-screen">
      <h1 className="text-xl font-bold mb-2">Before you continue</h1>
      <p className="text-sm text-white/60 mb-6">
        {APP_NAME} is information for adults who choose to bet. Confirm the items below to use your account.
      </p>

      <div className="space-y-4 rounded-card border border-white/[0.08] bg-card p-4">
        <label className="flex gap-3 items-start text-sm">
          <input
            type="checkbox"
            checked={ageOk}
            onChange={(e) => setAgeOk(e.target.checked)}
            className="mt-1"
            data-testid="age-checkbox"
          />
          <span>I am 18 years or older.</span>
        </label>
        <label className="flex gap-3 items-start text-sm">
          <input
            type="checkbox"
            checked={termsOk}
            onChange={(e) => setTermsOk(e.target.checked)}
            className="mt-1"
            data-testid="terms-checkbox"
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
          className="mt-4 rounded-card border border-white/[0.08] bg-page/80 p-4 max-h-[40vh] overflow-y-auto text-sm text-white/75"
          data-testid="terms-panel"
        >
          <TermsBody />
        </div>
      ) : null}

      {error ? (
        <p className="text-sm text-red-300/90 mt-4" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={!canContinue || busy}
        className="w-full mt-6 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-page font-semibold py-3 text-sm"
        data-testid="onboarding-continue"
        onClick={async () => {
          setError(null);
          setBusy(true);
          const result = await onComplete();
          setBusy(false);
          if (!result.ok) setError(result.message ?? "Could not save.");
        }}
      >
        {busy ? "Saving…" : "Continue"}
      </button>
    </div>
  );
}