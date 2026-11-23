"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { getErrorMessage } from "@/shared/api/client";
import {
  clearVerificationChallenge,
  loadVerificationChallenge,
  updateVerificationChallenge,
  type StoredVerificationChallenge,
} from "@/shared/lib/verification-challenge";
import type { VerificationChannel } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/cn";
import { ArrowLeft, ArrowRight, Mail, Phone, RefreshCw, ShieldCheck } from "@/shared/ui/icons";

const RESEND_SECONDS = 60;

export function VerifyForm() {
  const {
    user,
    setUser,
    verifyLoginChallenge,
    verifyOtpLogin,
    resendVerificationCode,
  } = useAuth();
  const router = useRouter();

  const [challenge, setChallenge] = useState<StoredVerificationChallenge | null>(null);
  const [ready, setReady] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [singleCode, setSingleCode] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [channel, setChannel] = useState<VerificationChannel>("email");
  const [busyChannel, setBusyChannel] = useState<VerificationChannel | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});

  useEffect(() => {
    setChallenge(loadVerificationChallenge());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!Object.values(cooldowns).some((seconds) => seconds > 0)) return;

    const timer = window.setInterval(() => {
      setCooldowns((current) => {
        const next = { ...current };
        for (const channel of Object.keys(next)) {
          if (next[channel] > 0) next[channel] -= 1;
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldowns]);

  function goBackToLogin() {
    clearVerificationChallenge();
    router.replace("/login");
  }

  function finish() {
    clearVerificationChallenge();
    router.replace(challenge?.nextPath ?? "/dashboard");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge) return;

    setLoading(true);
    setError(null);

    try {
      if (challenge.flow === "otp_login") {
        const response = await verifyOtpLogin({
          challenge_token: challenge.token,
          code: singleCode.trim(),
        });
        if (response.token) {
          setUser(response.user ?? null);
          finish();
          return;
        }
        setError("We could not complete the sign-in. Please try again.");
        return;
      }

      // Password sign-in accepts either code; registration still needs both.
      const isTwoFa = challenge.flow === "login_2fa";
      const response = await verifyLoginChallenge({
        challenge_token: challenge.token,
        email_code: isTwoFa && channel !== "email" ? undefined : emailCode.trim() || undefined,
        sms_code: isTwoFa && channel !== "phone" ? undefined : smsCode.trim() || undefined,
      });

      const updated = updateVerificationChallenge(challenge, response);
      setChallenge(updated);

      if (response.token) {
        setUser(response.user ?? null);
        finish();
        return;
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  /** Save a mobile number first; the backend texts a code to it right away. */
  async function handleAttachPhone() {
    if (!challenge || !phone.trim()) return;

    setAttaching(true);
    setError(null);
    try {
      const response = await verifyLoginChallenge({
        challenge_token: challenge.token,
        phone: phone.trim(),
      });
      setChallenge(updateVerificationChallenge(challenge, response));
      setPhone("");
      setChannel("phone");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setAttaching(false);
    }
  }

  async function handleResend(channel: VerificationChannel) {
    if (!challenge) return;

    setBusyChannel(channel);
    setError(null);

    try {
      const response = await resendVerificationCode({
        challenge_token: challenge.token,
        channel,
      });
      setChallenge(updateVerificationChallenge(challenge, response));
      setCooldowns((current) => ({ ...current, [channel]: RESEND_SECONDS }));
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setBusyChannel(null);
    }
  }

  function resendButton(channel: VerificationChannel) {
    const seconds = cooldowns[channel] ?? 0;
    return (
      <button
        type="button"
        onClick={() => handleResend(channel)}
        disabled={seconds > 0 || busyChannel === channel}
        className="text-[11px] font-semibold text-brand-700 transition hover:text-brand-800 disabled:cursor-not-allowed disabled:text-stone-400"
      >
        {seconds > 0 ? `Resend in ${seconds}s` : "Resend code"}
      </button>
    );
  }

  if (!ready) {
    return <p className="text-sm text-stone-500">Preparing verification…</p>;
  }

  if (user) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title="You're all set">
          Your identity is verified. You can continue to your dashboard.
        </Alert>
        <Button size="lg" className="w-full" onClick={() => router.replace(challenge?.nextPath ?? "/dashboard")}>
          Continue
          <ArrowRight size={16} />
        </Button>
      </div>
    );
  }

  if (!challenge) {
    return (
      <div className="space-y-5">
        <Alert tone="warning" title="No pending verification">
          Start from the sign-in page and we&apos;ll send you a code.
        </Alert>
        <Button size="lg" variant="outline" className="w-full" onClick={goBackToLogin}>
          <ArrowLeft size={16} /> Back to sign in
        </Button>
      </div>
    );
  }

  const isOtpLogin = challenge.flow === "otp_login";
  const isSocial = challenge.flow === "social_login";
  const isTwoFa = challenge.flow === "login_2fa";
  const singleChannel = challenge.channels[0];

  return (
    <div className="space-y-5">
      <Alert tone="info" title="One more step">
        {isOtpLogin
          ? `Enter the code we sent to ${singleChannel === "phone" ? challenge.destination.phone : challenge.destination.email}.`
          : isSocial
            ? challenge.phoneRequired
              ? "Your email is verified. Add your mobile number and we'll text you a code to finish setting up your account."
              : `Enter the SMS code sent to ${challenge.destination.phone}. Your email is already verified.`
            : isTwoFa
              ? "Enter the code sent to your email or mobile number — either one is enough. Codes expire in 10 minutes."
              : "Enter the codes sent to your email address and mobile number. They expire in 10 minutes."}
      </Alert>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        {isOtpLogin ? (
          <Field label={singleChannel === "phone" ? "SMS verification code" : "Email verification code"} required>
            <Input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6-digit code"
              value={singleCode}
              onChange={(event) => setSingleCode(event.target.value)}
            />
          </Field>
        ) : (
          <>
            {challenge.phoneRequired ? (
              <Field
                label="Mobile number"
                hint={
                  isSocial
                    ? "Add the number where we should text your code."
                    : "Optional — add a number if you'd rather verify by SMS."
                }
                required={isSocial}
              >
                <div className="space-y-2">
                  <div className="relative">
                    <Phone
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
                    />
                    <Input
                      type="tel"
                      required={isSocial}
                      className="pl-10"
                      placeholder="0917 123 4567"
                      pattern={String.raw`(?:\+?63|0)?9\d{9}`}
                      title="Enter a valid Philippine mobile number"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleAttachPhone}
                    loading={attaching}
                    disabled={!phone.trim()}
                  >
                    Text me a code
                  </Button>
                </div>
              </Field>
            ) : null}

            {isTwoFa ? (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
                <button
                  type="button"
                  onClick={() => setChannel("email")}
                  className={cn(
                    "rounded-lg px-3 py-2 text-xs font-semibold transition",
                    channel === "email"
                      ? "bg-white text-stone-900 shadow-sm"
                      : "text-stone-500 hover:text-stone-700",
                  )}
                >
                  Email code
                </button>
                <button
                  type="button"
                  onClick={() => setChannel("phone")}
                  disabled={!challenge.destination.phone}
                  className={cn(
                    "rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:text-stone-300",
                    channel === "phone"
                      ? "bg-white text-stone-900 shadow-sm"
                      : "text-stone-500 hover:text-stone-700",
                  )}
                >
                  SMS code
                </button>
              </div>
            ) : null}

            {!isSocial && (!isTwoFa || channel === "email") ? (
              <Field label="Email verification code" required>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                      <Mail size={12} /> Sent to {challenge.destination.email}
                    </span>
                    {resendButton("email")}
                  </div>
                  <Input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6-digit code"
                    value={emailCode}
                    onChange={(event) => setEmailCode(event.target.value)}
                  />
                  {challenge.codes?.email ? (
                    <p className="text-[11px] text-stone-400">Dev code: {challenge.codes.email}</p>
                  ) : null}
                </div>
              </Field>
            ) : null}

            {challenge.destination.phone && !challenge.phoneRequired && (!isTwoFa || channel === "phone") ? (
              <Field label="SMS verification code" required>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                      <Phone size={12} /> Sent to {challenge.destination.phone}
                    </span>
                    {resendButton("phone")}
                  </div>
                  <Input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6-digit code"
                    value={smsCode}
                    onChange={(event) => setSmsCode(event.target.value)}
                  />
                  {challenge.codes?.phone ? (
                    <p className="text-[11px] text-stone-400">Dev code: {challenge.codes.phone}</p>
                  ) : null}
                </div>
              </Field>
            ) : null}
          </>
        )}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Verify and continue
          {!loading ? <ArrowRight size={16} /> : null}
        </Button>

        {isOtpLogin ? (
          <div className="flex items-center justify-center gap-2 text-[11px] text-stone-500">
            <RefreshCw size={12} /> {resendButton(singleChannel ?? "email")}
          </div>
        ) : null}
      </form>

      <div className="flex items-center justify-center gap-2 rounded-xl bg-stone-50 p-3 text-[11px] text-stone-500">
        <ShieldCheck size={14} className="text-brand-600" />
        Codes are single-use. Never share them with anyone.
      </div>

      <button
        type="button"
        onClick={goBackToLogin}
        className="flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
      >
        <ArrowLeft size={14} /> Back to sign in
      </button>
    </div>
  );
}
