"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { getErrorMessage } from "@/shared/api/client";
import { isVerificationChallenge } from "@/shared/api/auth";
import {
  saveOnboardingDraft,
  saveVerificationChallenge,
} from "@/shared/lib/verification-challenge";
import { DEMO_ACCOUNTS } from "@/shared/constants";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { ArrowRight, Lock, Mail, Phone, ShieldCheck } from "@/shared/ui/icons";
import { SocialSignIn } from "@/features/auth/components/social-sign-in";

type LoginMode = "password" | "code";

export function LoginForm() {
  const { login, requestLoginCode, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("next");
    if (requested && requested.startsWith("/")) setNextPath(requested);
    const savedEmail = window.localStorage.getItem("cropdirect_last_email");
    if (savedEmail) setEmail(savedEmail);
  }, []);

  const destination = nextPath ?? "/dashboard";

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(destination);
    }
  }, [authLoading, user, router, destination]);

  function switchMode(next: LoginMode) {
    setMode(next);
    setError(null);
  }

  async function handlePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const normalizedEmail = email.trim();
      window.localStorage.setItem("cropdirect_last_email", normalizedEmail);
      const response = await login({ email: normalizedEmail, password });

      // Draft account that left mid-sign-up: resume at Step 5 (Documents) or Step 6 (Verify).
      if (response.onboarding_required && response.user) {
        saveOnboardingDraft({
          user: response.user,
          nextStep: response.next_step ?? "documents",
          skipVerification: Boolean(response.skip_verification),
          challengeToken: response.challenge_token,
          channels: response.channels,
          destination: response.destination,
          codes: response.codes,
          nextPath: destination,
        });
        router.push("/register?resume=onboarding");
        return;
      }

      if (isVerificationChallenge(response)) {
        saveVerificationChallenge(response, destination);
        router.push("/verify");
        return;
      }

      router.replace(destination);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  async function handleCodeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await requestLoginCode({ identifier: identifier.trim() });
      if (isVerificationChallenge(response)) {
        saveVerificationChallenge(response, destination);
        router.push("/verify");
        return;
      }
      setError("We could not start a code sign-in. Please try again.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    switchMode("password");
    setEmail(demoEmail);
    setPassword(demoPassword);
  }

  return (
    <div className="space-y-6">
      <SocialSignIn mode="login" nextPath={destination} />

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => switchMode("password")}
          className={cn(
            "rounded-lg px-3 py-2 text-xs font-semibold transition",
            mode === "password"
              ? "bg-white text-stone-900 shadow-sm"
              : "text-stone-500 hover:text-stone-700",
          )}
        >
          Password
        </button>
        <button
          type="button"
          onClick={() => switchMode("code")}
          className={cn(
            "rounded-lg px-3 py-2 text-xs font-semibold transition",
            mode === "code"
              ? "bg-white text-stone-900 shadow-sm"
              : "text-stone-500 hover:text-stone-700",
          )}
        >
          Verification code
        </button>
      </div>

      {mode === "password" ? (
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}

          <Field label="Email address" required>
            <div className="relative">
              <Mail
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
              />
              <Input
                type="email"
                required
                autoComplete="email"
                placeholder="you@cropdirect.ph"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="pl-10"
              />
            </div>
          </Field>

          <Field label="Password" required>
            <div className="relative">
              <Lock
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
              />
              <Input
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="pl-10"
              />
            </div>
            <div className="mt-2 flex justify-end">
              <Link href="/forgot-password" className="text-xs font-semibold text-brand-700 hover:text-brand-800">
                Forgot your password?
              </Link>
            </div>
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Sign in
            {!loading ? <ArrowRight size={16} /> : null}
          </Button>
          <p className="flex items-start gap-2 rounded-xl bg-brand-50/70 p-3 text-[11px] leading-5 text-brand-800">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            New devices verify once by email or mobile code, then stay trusted for 30 days even if you sign out.
          </p>
        </form>
      ) : (
        <form onSubmit={handleCodeSubmit} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}

          <Field
            label="Email address or mobile number"
            hint="We'll send a one-time code to the matching account."
            required
          >
            <div className="relative">
              <Phone
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
              />
              <Input
                required
                placeholder="you@cropdirect.ph or 0917 123 4567"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                className="pl-10"
              />
            </div>
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Send me a code
            {!loading ? <ArrowRight size={16} /> : null}
          </Button>
        </form>
      )}

      {mode === "password" ? (
        <div>
          <div className="mb-3 flex items-center gap-3">
            <span className="h-px flex-1 bg-stone-200" />
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
              Demo accounts
            </span>
            <span className="h-px flex-1 bg-stone-200" />
          </div>
          <div className="grid gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => fillDemo(account.email, account.password)}
                className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-stone-800">{account.role}</span>
                  <span className="block truncate text-[11px] text-stone-500">{account.note}</span>
                </span>
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-brand-700">
                  Use
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-[11px] text-stone-400">
            All demo passwords are <span className="font-mono font-semibold">password123</span>.
          </p>
        </div>
      ) : null}

      <p className="text-center text-sm text-stone-500">
        New to CropDirect?{" "}
        <Link href="/register" className="font-semibold text-brand-700 hover:text-brand-800">
          Create an account
        </Link>
      </p>
    </div>
  );
}