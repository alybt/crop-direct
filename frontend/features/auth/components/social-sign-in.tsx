"use client";

import { useState } from "react";
import { getErrorMessage } from "@/shared/api/client";
import { isSupabaseConfigured, startSocialSignIn } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Google } from "@/shared/ui/icons";
import type { Role } from "@/shared/types";

interface SocialSignInProps {
  /** "login" labels the button "Log in with Google"; "register" uses "Sign up". */
  mode: "login" | "register";
  /** Role applied only when the social sign-in creates a new account. */
  role?: Extract<Role, "manager" | "buyer" | "business_owner">;
  /** Where to land after sign-in completes. */
  nextPath?: string;
}

/**
 * "Continue with Google" powered by Supabase Auth. The button is hidden until
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are configured.
 * More providers (github, facebook, apple, ...) can be added here once they
 * are enabled in the Supabase dashboard.
 */
export function SocialSignIn({ mode, role, nextPath }: SocialSignInProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isSupabaseConfigured) return null;

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      // The browser leaves for Google here; the return trip lands on /auth/callback.
      await startSocialSignIn("google", { nextPath, role });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        loading={loading}
        onClick={handleClick}
      >
        {!loading ? <Google size={18} /> : null}
        {mode === "register" ? "Sign up with Google" : "Log in with Google"}
      </Button>
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-stone-200" />
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
          or {mode === "register" ? "sign up" : "sign in"} with email
        </span>
        <span className="h-px flex-1 bg-stone-200" />
      </div>
    </div>
  );
}