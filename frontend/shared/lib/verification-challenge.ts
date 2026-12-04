import type { AuthChallenge, AuthResponse } from "@/shared/api/auth";
import type { User, VerificationChannel, VerificationFlow } from "@/shared/types";

const STORAGE_KEY = "cropdirect_verification_challenge";
const ONBOARDING_KEY = "cropdirect_onboarding_draft";

export interface StoredVerificationChallenge {
  token: string;
  flow: VerificationFlow;
  channels: VerificationChannel[];
  phoneRequired: boolean;
  destination: { email?: string | null; phone?: string | null };
  codes?: Partial<Record<VerificationChannel, string>>;
  resendWaitSeconds?: number;
  nextPath?: string;
}

export interface OnboardingDraft {
  user: User;
  nextStep: "personal" | "documents" | "verify";
  skipVerification: boolean;
  challengeToken?: string;
  channels?: VerificationChannel[];
  destination?: { email?: string | null; phone?: string | null };
  codes?: Partial<Record<VerificationChannel, string>>;
  invitationCode?: string;
  nextPath?: string;
}

export function saveVerificationChallenge(
  challenge: AuthChallenge,
  nextPath?: string,
): StoredVerificationChallenge {
  const stored: StoredVerificationChallenge = {
    token: challenge.challenge_token,
    flow: challenge.flow,
    channels: challenge.channels ?? [],
    phoneRequired: Boolean(challenge.phone_required),
    destination: challenge.destination ?? {},
    codes: challenge.codes,
    resendWaitSeconds: challenge.resend_wait_seconds ?? 60,
    nextPath,
  };

  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  }

  return stored;
}

export function updateVerificationChallenge(
  challenge: StoredVerificationChallenge,
  response: AuthResponse,
): StoredVerificationChallenge {
  const updated: StoredVerificationChallenge = {
    ...challenge,
    token: response.challenge_token ?? challenge.token,
    flow: response.flow ?? challenge.flow,
    channels: response.channels ?? challenge.channels,
    phoneRequired: Boolean(response.phone_required),
    destination: response.destination ?? challenge.destination,
    codes: response.codes ?? challenge.codes,
    resendWaitSeconds: response.resend_wait_seconds ?? challenge.resendWaitSeconds ?? 60,
  };

  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }

  return updated;
}

export function loadVerificationChallenge(): StoredVerificationChallenge | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredVerificationChallenge;
    return parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

export function clearVerificationChallenge(): void {
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(STORAGE_KEY);
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): OnboardingDraft {
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(ONBOARDING_KEY, JSON.stringify(draft));
  }
  return draft;
}

export function loadOnboardingDraft(): OnboardingDraft | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(ONBOARDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OnboardingDraft;
    return parsed?.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export function clearOnboardingDraft(): void {
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(ONBOARDING_KEY);
  }
}