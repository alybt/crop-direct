"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { getErrorMessage } from "@/shared/api/client";
import { DEMO_ACCOUNTS } from "@/shared/constants";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { ArrowRight, Lock, Mail } from "@/shared/ui/icons";

export function LoginForm() {
  const { login, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("next");
    if (requested && requested.startsWith("/")) setNextPath(requested);
  }, []);

  const destination = nextPath ?? "/dashboard";

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(destination);
    }
  }, [authLoading, user, router, destination]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login({ email: email.trim(), password });
      router.replace(destination);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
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
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Sign in
          {!loading ? <ArrowRight size={16} /> : null}
        </Button>
      </form>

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

      <p className="text-center text-sm text-stone-500">
        New to CropDirect?{" "}
        <Link href="/register" className="font-semibold text-brand-700 hover:text-brand-800">
          Create an account
        </Link>
      </p>
    </div>
  );
}
