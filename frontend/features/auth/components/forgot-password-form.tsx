"use client";

import { useState } from "react";
import Link from "next/link";
import { forgotPasswordRequest } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { ArrowLeft, ArrowRight, Mail } from "@/shared/ui/icons";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await forgotPasswordRequest({ email: email.trim() });
      setSent(true);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title="Check your email">
          If an account matches <span className="font-semibold">{email.trim()}</span>, we sent a
          password reset link. Open it to choose a new password.
        </Alert>
        <Link
          href="/login"
          className="flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={14} /> Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Field label="Email address" hint="We'll send a password reset link to this email." required>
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

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Send reset link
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
