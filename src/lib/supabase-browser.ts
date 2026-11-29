import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { profileOnboardingComplete, type ProfileGateInput } from "@lib/profile-onboarding";

export type ProfileRow = ProfileGateInput & {
  id: string;
  email: string;
  created_at: string;
  display_name?: string | null;
  my_bookie?: string | null;
  settings?: Record<string, unknown>;
};

export { profileOnboardingComplete };

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function supabaseConfigured(): boolean {
  return Boolean(url?.trim() && anonKey?.trim());
}

let client: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!supabaseConfigured()) return null;
  if (!client) {
    client = createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }
  return client;
}