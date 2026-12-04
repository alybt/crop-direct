"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { getErrorMessage } from "@/shared/api/client";
import { isVerificationChallenge } from "@/shared/api/auth";
import {
  saveOnboardingDraft,
  saveVerificationChallenge,
} from "@/shared/lib/verification-challenge";
import { getSupabase } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { ArrowLeft, Loader } from "@/shared/ui/icons";
import type { OnboardingRole } from "@/shared/types";

/**
 * Landing page for the Supabase OAuth redirect. Exchanges the Supabase session
 * for a CropDirect token:
 * - Completed accounts go straight to their destination (Google already verified email).
 * - New/draft accounts save onboarding state and resume Steps 3–5 on /register (skipping Step 6).
 */
export function SocialCallback() {
  const { socialLogin, setUser } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    async function complete() {
      const params = new URLSearchParams(window.location.search);
      const nextParam = params.get("next");
      const nextPath = nextParam && nextParam.startsWith("/") ? nextParam : "/dashboard";
      const roleParam = params.get("role");
      const inviteParam = params.get("invite") ?? undefined;
      const role =
        roleParam === "buyer" ||
        roleParam === "farmer" ||
        roleParam === "business_owner" ||
        roleParam === "manager"
          ? (roleParam as OnboardingRole)
          : undefined;

      if (params.get("error")) {
        setError(
          params.get("error_description") ?? "The social sign-in was cancelled. Please try again.",
        );
        return;
      }

      const supabase = getSupabase();
      if (!supabase) {
        setError("Social sign-in is not configured. Please use email sign-in instead.");
        return;
      }

      let { data } = await supabase.auth.getSession();
      if (!data.session) {
        const code = params.get("code");
        if (code) {
          const exchanged = await supabase.auth.exchangeCodeForSession(code);
          if (exchanged.error) throw exchanged.error;
          data = exchanged.data;
        }
      }
      if (!data.session) {
        setError("We could not read your social sign-in session. Please try again.");
        return;
      }

      const response = await socialLogin({
        access_token: data.session.access_token,
        role,
      });

      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);

      // New or unfinished Google account: continue Steps 3–5 on /register (Step 6 is skipped).
      if (response.onboarding_required && response.user) {
        saveOnboardingDraft({
          user: response.user,
          nextStep: response.next_step ?? "personal",
          skipVerification: response.skip_verification ?? true,
          invitationCode: inviteParam,
          nextPath,
        });
        router.replace("/register?resume=google");
        return;
      }

      if (isVerificationChallenge(response)) {
        saveVerificationChallenge(response, nextPath);
        router.replace("/verify");
        return;
      }

      if (response.token) {
        setUser(response.user ?? null);
        router.replace(nextPath);
        return;
      }

      setError("We could not complete the sign-in. Please try again.");
    }

    complete().catch((reason: unknown) => setError(getErrorMessage(reason)));
  }, [router, socialLogin, setUser]);

  if (error) {
    return (
      <div className="space-y-5">
        <Alert tone="error" title="Sign-in failed">
          {error}
        </Alert>
        <Button variant="outline" size="lg" className="w-full" onClick={() => router.replace("/login")}>
          <ArrowLeft size={16} /> Back to sign in
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <Loader size={24} className="animate-spin text-brand-600" />
      <p className="text-sm font-medium text-stone-700">Completing your sign-in…</p>
      <p className="text-xs text-stone-500">Hang tight while we confirm your account.</p>
    </div>
  );
}