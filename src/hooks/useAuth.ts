import { useCallback, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { profileOnboardingComplete } from "@lib/profile-onboarding";
import {
  getSupabaseBrowserClient,
  supabaseConfigured,
  type ProfileRow,
} from "../lib/supabase-browser";

export type AuthPhase =
  | "loading"
  | "signed_out"
  | "signed_in"
  | "onboarding"
  | "ready";

export type AuthScreenMode = "sign_in" | "create" | "forgot" | "reset";

function authRedirectTo(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.origin}${import.meta.env.BASE_URL}`;
}

function friendlyAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts — wait a minute and try again.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Email or password didn’t match. Try again or reset your password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirm your email first — check your inbox for the link.";
  }
  if (lower.includes("invalid") && lower.includes("email")) {
    return "Enter a valid email address.";
  }
  if (lower.includes("password") && (lower.includes("weak") || lower.includes("short"))) {
    return "Use at least 8 characters for your password.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (lower.includes("signup") && lower.includes("disabled")) {
    return "Email sign-up is not enabled yet.";
  }
  return "Something went wrong. Try again.";
}

export function useAuth() {
  const [phase, setPhase] = useState<AuthPhase>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [authScreenMode, setAuthScreenMode] = useState<AuthScreenMode>("sign_in");

  const syncPhase = useCallback((nextSession: Session | null, nextProfile: ProfileRow | null) => {
    if (!nextSession) {
      setPhase("signed_out");
      return;
    }
    if (!profileOnboardingComplete(nextProfile)) {
      setPhase("onboarding");
      return;
    }
    setPhase("ready");
  }, []);

  const applyMetadataToProfile = useCallback(async (u: User, row: ProfileRow | null) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return row;
    const metaAge = u.user_metadata?.age_confirmed_at;
    const metaTerms = u.user_metadata?.terms_accepted_at;
    if (!metaAge || !metaTerms) return row;
    if (row && profileOnboardingComplete(row)) return row;

    const patch = {
      age_confirmed_at: String(metaAge),
      terms_accepted_at: String(metaTerms),
    };
    const { data, error } = await sb
      .from("profiles")
      .update(patch)
      .eq("id", u.id)
      .select("id, email, created_at, age_confirmed_at, terms_accepted_at")
      .single();
    if (error) {
      const { data: inserted, error: insertErr } = await sb
        .from("profiles")
        .upsert(
          {
            id: u.id,
            email: u.email ?? "",
            ...patch,
          },
          { onConflict: "id" }
        )
        .select("id, email, created_at, age_confirmed_at, terms_accepted_at")
        .single();
      if (insertErr) {
        console.warn("profile metadata sync failed", insertErr.message);
        return row;
      }
      return inserted as ProfileRow;
    }
    return data as ProfileRow;
  }, []);

  const refreshProfile = useCallback(
    async (u: User) => {
      const sb = getSupabaseBrowserClient();
      if (!sb) return null;
      const { data, error } = await sb
        .from("profiles")
        .select("id, email, created_at, age_confirmed_at, terms_accepted_at")
        .eq("id", u.id)
        .maybeSingle();
      if (error) {
        console.warn("profile load failed", error.message);
        return applyMetadataToProfile(u, null);
      }
      const row = data as ProfileRow | null;
      return applyMetadataToProfile(u, row);
    },
    [applyMetadataToProfile]
  );

  useEffect(() => {
    const sb = getSupabaseBrowserClient();
    if (!supabaseConfigured() || !sb) {
      setPhase("ready");
      return;
    }

    let alive = true;

    const applySession = async (next: Session | null, event?: string) => {
      if (!alive) return;
      setSession(next);
      setUser(next?.user ?? null);
      if (event === "PASSWORD_RECOVERY") {
        setAuthScreenMode("reset");
        setPhase("signed_out");
        return;
      }
      if (!next?.user) {
        setProfile(null);
        syncPhase(null, null);
        return;
      }
      const row = await refreshProfile(next.user);
      if (!alive) return;
      setProfile(row);
      syncPhase(next, row);
    };

    sb.auth.getSession().then(({ data }) => applySession(data.session));

    const { data: sub } = sb.auth.onAuthStateChange((event, next) => {
      void applySession(next, event);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshProfile, syncPhase]);

  useEffect(() => {
    if (session) {
      syncPhase(session, profile);
    }
  }, [profile, session, syncPhase]);

  const signInWithPassword = async (email: string, password: string) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return { ok: false as const, message: "Sign-in is not configured for this build." };
    }
    const { error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    return { ok: true as const };
  };

  const signUp = async (
    email: string,
    password: string,
    accepted: { ageConfirmed: boolean; termsAccepted: boolean }
  ) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return { ok: false as const, message: "Sign-in is not configured for this build." };
    }
    if (!accepted.ageConfirmed || !accepted.termsAccepted) {
      return { ok: false as const, message: "Confirm age and terms to create an account." };
    }
    const now = new Date().toISOString();
    const { error } = await sb.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: authRedirectTo(),
        data: {
          age_confirmed_at: now,
          terms_accepted_at: now,
        },
      },
    });
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    return { ok: true as const };
  };

  const sendPasswordReset = async (email: string) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return { ok: false as const, message: "Sign-in is not configured for this build." };
    }
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: authRedirectTo(),
    });
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    return { ok: true as const };
  };

  const updatePassword = async (password: string) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return { ok: false as const, message: "Sign-in is not configured for this build." };
    }
    const { error } = await sb.auth.updateUser({ password });
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    await sb.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setAuthScreenMode("sign_in");
    setPhase("signed_out");
    return { ok: true as const };
  };

  const signOut = async () => {
    const sb = getSupabaseBrowserClient();
    if (sb) await sb.auth.signOut();
    setProfile(null);
    setSession(null);
    setUser(null);
    setAuthScreenMode("sign_in");
    setPhase(supabaseConfigured() ? "signed_out" : "ready");
  };

  const completeOnboarding = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb || !user) return { ok: false as const, message: "Not signed in." };
    const now = new Date().toISOString();
    const { data, error } = await sb
      .from("profiles")
      .update({ age_confirmed_at: now, terms_accepted_at: now })
      .eq("id", user.id)
      .select("id, email, created_at, age_confirmed_at, terms_accepted_at")
      .single();
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    setProfile(data as ProfileRow);
    setPhase("ready");
    return { ok: true as const };
  };

  return {
    phase,
    session,
    user,
    profile,
    authScreenMode,
    setAuthScreenMode,
    signInWithPassword,
    signUp,
    sendPasswordReset,
    updatePassword,
    signOut,
    completeOnboarding,
    authConfigured: supabaseConfigured(),
  };
}