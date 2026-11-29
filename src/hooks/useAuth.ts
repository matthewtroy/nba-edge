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

export function useAuth() {
  const [phase, setPhase] = useState<AuthPhase>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [guestBrowse, setGuestBrowse] = useState(false);

  const refreshProfile = useCallback(async (u: User) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return null;
    const { data, error } = await sb
      .from("profiles")
      .select("id, email, created_at, age_confirmed_at, terms_accepted_at")
      .eq("id", u.id)
      .maybeSingle();
    if (error) {
      console.warn("profile load failed", error.message);
      return null;
    }
    return data as ProfileRow | null;
  }, []);

  const syncPhase = useCallback(
    (nextSession: Session | null, nextProfile: ProfileRow | null, guest: boolean) => {
      if (guest && !nextSession) {
        setPhase("ready");
        return;
      }
      if (!nextSession) {
        setPhase("signed_out");
        return;
      }
      if (!profileOnboardingComplete(nextProfile)) {
        setPhase("onboarding");
        return;
      }
      setPhase("ready");
    },
    []
  );

  useEffect(() => {
    const sb = getSupabaseBrowserClient();
    if (!supabaseConfigured() || !sb) {
      setPhase("ready");
      return;
    }

    let alive = true;

    const applySession = async (next: Session | null) => {
      if (!alive) return;
      setSession(next);
      setUser(next?.user ?? null);
      if (!next?.user) {
        setProfile(null);
        syncPhase(null, null, guestBrowse);
        return;
      }
      const row = await refreshProfile(next.user);
      if (!alive) return;
      setProfile(row);
      syncPhase(next, row, guestBrowse);
    };

    sb.auth.getSession().then(({ data }) => applySession(data.session));

    const { data: sub } = sb.auth.onAuthStateChange((_event, next) => {
      void applySession(next);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [guestBrowse, refreshProfile, syncPhase]);

  useEffect(() => {
    if (session) {
      syncPhase(session, profile, guestBrowse);
    }
  }, [guestBrowse, profile, session, syncPhase]);

  const sendMagicLink = async (email: string) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return { ok: false as const, message: "Sign-in is not configured for this build." };
    }
    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}${import.meta.env.BASE_URL}`
        : undefined;
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (error) {
      return { ok: false as const, message: friendlyAuthError(error.message) };
    }
    return { ok: true as const };
  };

  const signOut = async () => {
    const sb = getSupabaseBrowserClient();
    if (sb) await sb.auth.signOut();
    setGuestBrowse(false);
    setProfile(null);
    setSession(null);
    setUser(null);
    setPhase(supabaseConfigured() ? "signed_out" : "ready");
  };

  const continueAsGuest = () => {
    setGuestBrowse(true);
    setPhase("ready");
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
    guestBrowse,
    sendMagicLink,
    signOut,
    continueAsGuest,
    completeOnboarding,
    authConfigured: supabaseConfigured(),
  };
}

function friendlyAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts — wait a minute and try again.";
  }
  if (lower.includes("invalid") && lower.includes("email")) {
    return "Enter a valid email address.";
  }
  if (lower.includes("signup") && lower.includes("disabled")) {
    return "Email sign-in is not enabled yet.";
  }
  return "Something went wrong sending your link. Try again.";
}