import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { OnboardingRole } from "@/shared/types";

const supabaseUrl = (() => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return undefined;
  try {
    // Accept both "https://<ref>.supabase.co" and ".../rest/v1/".
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
  } catch {
    return undefined;
  }
})();
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Social sign-in buttons are hidden until both env values are set. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl as string, supabaseAnonKey as string);
  }
  return client;
}

/**
 * Start the OAuth redirect for a provider enabled in the Supabase dashboard
 * (google, github, facebook, apple, ...). Supabase sends the user back to
 * /auth/callback, where the session is exchanged for a CropDirect token.
 */
export async function startSocialSignIn(
  provider: "google" | "github" | "facebook" | "apple",
  options: { nextPath?: string; role?: OnboardingRole; invitationCode?: string } = {},
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error(
      "Social sign-in is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  const params = new URLSearchParams();
  if (options.nextPath && options.nextPath.startsWith("/")) params.set("next", options.nextPath);
  if (options.role) params.set("role", options.role);
  if (options.invitationCode?.trim()) params.set("invite", options.invitationCode.trim());
  const query = params.toString();
  const redirectTo = `${window.location.origin}/auth/callback${query ? `?${query}` : ""}`;

  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo },
  });
  if (error) throw error;
}