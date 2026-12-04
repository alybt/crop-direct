"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { getErrorMessage } from "@/shared/api/client";
import {
  clearVerificationChallenge,
  loadVerificationChallenge,
  saveOnboardingDraft,
  updateVerificationChallenge,
  type StoredVerificationChallenge,
} from "@/shared/lib/verification-challenge";
import type { VerificationChannel } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/cn";
import { ArrowLeft, ArrowRight, Mail, Phone, RefreshCw, ShieldCheck } from "@/shared/ui/icons";

const DEFAULT_RESEND_SECONDS = 60;

export function VerifyForm() {
  const {
    user,
    setUser,
    verifyLoginChallenge,
    verifyOtpLogin,
    resendVerificationCode,
    updateVerificationContact,
  } = useAuth();
  const router = useRouter();

  const [challenge, setChallenge] = useState<StoredVerificationChallenge | null>(null);
  const [ready, setReady] = useState(false);
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [editingContact, setEditingContact] = useState(false);
  const [newContactValue, setNewContactValue] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [channel, setChannel] = useState<VerificationChannel>("email");
  const [busyChannel, setBusyChannel] = useState<VerificationChannel | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});

  useEffect(() => {
    const loaded = loadVerificationChallenge();
    setChallenge(loaded);
    if (loaded?.channels?.length === 1) {
      setChannel(loaded.channels[0]);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!Object.values(cooldowns).some((seconds) => seconds > 0)) return;

    const timer = window.setInterval(() => {
      setCooldowns((current) => {
        const next = { ...current };
        for (const key of Object.keys(next)) {
          if (next[key] > 0) next[key] -= 1;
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

    const trimmed = code.trim();
    if (!trimmed) {
      setError("Enter the verification code to continue.");
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (challenge.flow === "otp_login") {
        const response = await verifyOtpLogin({
          challenge_token: challenge.token,
          code: trimmed,
        });
        if (response.onboarding_required && response.user) {
          saveOnboardingDraft({
            user: response.user,
            nextStep: response.next_step ?? "documents",
            skipVerification: true,
            nextPath: challenge.nextPath,
          });
          clearVerificationChallenge();
          router.replace("/register?resume=onboarding");
          return;
        }
        if (response.token) {
          setUser(response.user ?? null);
          finish();
          return;
        }
        setError("We could not complete the sign-in. Please try again.");
        return;
      }

      const activeChannel: VerificationChannel =
        challenge.flow === "social_login" ? "phone" : channel;

      const response = await verifyLoginChallenge({
        challenge_token: challenge.token,
        channel: activeChannel,
        code: trimmed,
        auto_submit: true,
      });

      const updated = updateVerificationChallenge(challenge, response);
      setChallenge(updated);

      if (response.token) {
        setUser(response.user ?? null);
        finish();
        return;
      }

      if (response.contact_verified) {
        setNotice(response.message);
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  async function handleAttachPhone() {
    if (!challenge || !phone.trim()) return;

    setAttaching(true);
    setError(null);
    setNotice(null);
    try {
      const response = await verifyLoginChallenge({
        challenge_token: challenge.token,
        phone: phone.trim(),
      });
      setChallenge(updateVerificationChallenge(challenge, response));
      setPhone("");
      setChannel("phone");
      setNotice("Mobile number saved. Enter the SMS code we just sent.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setAttaching(false);
    }
  }

  async function handleUpdateContact() {
    if (!challenge || !newContactValue.trim()) return;

    setSavingContact(true);
    setError(null);
    setNotice(null);
    try {
      const response = await updateVerificationContact({
        challenge_token: challenge.token,
        channel,
        value: newContactValue.trim(),
      });
      setChallenge(updateVerificationChallenge(challenge, response));
      setEditingContact(false);
      setNewContactValue("");
      setCode("");
      setCooldowns((current) => ({
        ...current,
        [channel]: response.resend_wait_seconds ?? DEFAULT_RESEND_SECONDS,
      }));
      setNotice(response.message);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSavingContact(false);
    }
  }

  async function handleResend(targetChannel: VerificationChannel) {
    if (!challenge) return;

    setBusyChannel(targetChannel);
    setError(null);
    setNotice(null);

    try {
      const response = await resendVerificationCode({
        challenge_token: challenge.token,
        channel: targetChannel,
      });
      setChallenge(updateVerificationChallenge(challenge, response));
      setCooldowns((current) => ({
        ...current,
        [targetChannel]: response.resend_wait_seconds ?? DEFAULT_RESEND_SECONDS,
      }));
      setNotice("A new verification code has been sent.");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setBusyChannel(null);
    }
  }

  function resendButton(targetChannel: VerificationChannel) {
    const seconds = cooldowns[targetChannel] ?? 0;
    return (
      <button
        type="button"
        onClick={() => handleResend(targetChannel)}
        disabled={seconds > 0 || busyChannel === targetChannel}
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
  const isRegister = challenge.flow === "register";
  const supportsChannelSwitch = challenge.flow === "login_2fa" || isRegister;
  const activeChannel: VerificationChannel = isOtpLogin
    ? (challenge.channels[0] ?? "email")
    : isSocial
      ? "phone"
      : channel;
  const activeDestination =
    activeChannel === "phone" ? challenge.destination.phone : challenge.destination.email;
  const devCode = challenge.codes?.[activeChannel];

  return (
    <div className="space-y-5">
      <Alert tone="info" title="One more step">
        {isOtpLogin
          ? `Enter the code we sent to ${activeDestination ?? "your contact"}.`
          : isSocial
            ? challenge.phoneRequired
              ? "Add your mobile number and we'll text you a code to finish setting up your account."
              : `Enter the SMS code sent to ${challenge.destination.phone}.`
            : "Verify using either your email or mobile number — either one is enough. Codes work for 10 minutes."}
      </Alert>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {notice ? <Alert tone="success">{notice}</Alert> : null}

        {challenge.phoneRequired ? (
          <Field
            label="Mobile number"
            hint={
              isSocial
                ? "Add the number where we should text your code."
                : "Optional — add a Philippine mobile number if you prefer SMS."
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

        {supportsChannelSwitch ? (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setChannel("email");
                setCode("");
                setEditingContact(false);
                setError(null);
              }}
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
              onClick={() => {
                setChannel("phone");
                setCode("");
                setEditingContact(false);
                setError(null);
              }}
              disabled={!challenge.destination.phone}
              className={cn(
                "rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:text-stone-300",
                channel === "phone"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-stone-500 hover:text-stone-700",
              )}
            >
              Mobile code
            </button>
          </div>
        ) : null}

        <Field
          label={activeChannel === "phone" ? "SMS verification code" : "Email verification code"}
          required
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                {activeChannel === "phone" ? <Phone size={12} /> : <Mail size={12} />}
                Sent to {activeDestination ?? "your contact"}
              </span>
              {resendButton(activeChannel)}
            </div>
            <Input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6-digit code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            {devCode ? (
              <p className="text-[11px] text-stone-400">Dev code: {devCode}</p>
            ) : null}
          </div>
        </Field>

        {isRegister ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setEditingContact((current) => !current);
                setNewContactValue("");
                setError(null);
              }}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              {editingContact
                ? "Cancel change"
                : activeChannel === "email"
                  ? "Change email address"
                  : "Change mobile number"}
            </button>
            {editingContact ? (
              <div className="flex gap-2">
                <Input
                  type={activeChannel === "email" ? "email" : "tel"}
                  placeholder={activeChannel === "email" ? "correct@email.com" : "0917 123 4567"}
                  value={newContactValue}
                  onChange={(event) => setNewContactValue(event.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={savingContact}
                  disabled={!newContactValue.trim()}
                  onClick={handleUpdateContact}
                >
                  Save &amp; send
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Verify and continue
          {!loading ? <ArrowRight size={16} /> : null}
        </Button>

        {isOtpLogin ? (
          <div className="flex items-center justify-center gap-2 text-[11px] text-stone-500">
            <RefreshCw size={12} /> {resendButton(activeChannel)}
          </div>
        ) : null}
      </form>

      <div className="flex items-center justify-center gap-2 rounded-xl bg-stone-50 p-3 text-[11px] text-stone-500">
        <ShieldCheck size={14} className="text-brand-600" />
        Once verified, this device stays trusted for 30 days even if you sign out.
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