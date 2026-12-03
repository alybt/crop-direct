"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { resetPasswordRequest } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { ArrowLeft, ArrowRight, Lock } from "@/shared/ui/icons";

export function ResetPasswordForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") ?? "");
    setEmail(params.get("email") ?? "");
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== passwordConfirmation) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await resetPasswordRequest({
        email: email.trim(),
        token,
        password,
        password_confirmation: passwordConfirmation,
      });
      setDone(true);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title="Password updated">
          Your password has been reset. You can now sign in with your new password.
        </Alert>
        <Button size="lg" className="w-full" onClick={() => router.replace("/login")}>
          Continue to sign in
          <ArrowRight size={16} />
        </Button>
      </div>
    );
  }

  const missingLink = !token || !email;

  return (
    <div className="space-y-6">
      {missingLink ? (
        <Alert tone="warning" title="Invalid reset link">
          This password reset link is missing information. Request a new one from the sign-in page.
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Field label="Email address" required>
          <div className="relative">
            <Input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
          </div>
        </Field>

        <Field label="New password" required hint="At least 8 characters.">
          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
            />
            <Input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pl-10"
            />
          </div>
        </Field>

        <Field label="Confirm new password" required>
          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
            />
            <Input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              value={passwordConfirmation}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
              className="pl-10"
            />
          </div>
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={loading} disabled={missingLink}>
          Reset password
          {!loading ? <ArrowRight size={16} /> : null}
        </Button>
      </form>

      <Link
        href="/login"
        className="flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
      >
        <ArrowLeft size={14} /> Back to sign in
      </Link>
    </div>
  );
}