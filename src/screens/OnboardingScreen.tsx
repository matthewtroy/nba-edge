import { useState } from "react";
import { APP_NAME } from "../config/brand";

interface Props {
  onComplete: () => Promise<{ ok: boolean; message?: string }>;
}

/** Fallback when a signed-in profile is missing compliance timestamps (legacy accounts). */
export function OnboardingScreen({ onComplete }: Props) {
  const [ageOk, setAgeOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="min-h-full px-4 py-8" data-testid="onboarding-screen">
      <h1 className="text-xl font-bold mb-2">Before you continue</h1>
      <p className="text-sm text-white/60 mb-6">
        {APP_NAME} is information for adults who choose to bet. Confirm below to use your account.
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
      </div>

      {error ? (
        <p className="text-sm text-red-300/90 mt-4" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={!ageOk || busy}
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