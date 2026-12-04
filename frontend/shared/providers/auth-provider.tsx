"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { TOKEN_KEY } from "@/shared/api/client";
import {
  DEVICE_TOKEN_KEY,
  completeSocialProfileRequest,
  downgradeToFarmerRequest,
  loginRequest,
  logoutRequest,
  meRequest,
  registerRequest,
  requestOtpLogin,
  resendVerificationCode,
  sendRegistrationCodeRequest,
  socialLoginRequest,
  submitRegistrationRequest,
  updateVerificationContactRequest,
  verifyInvitationCodeRequest,
  verifyLoginChallenge,
  verifyOtpLogin,
  type AuthResponse,
  type CompleteSocialProfilePayload,
  type InvitationVerifyResponse,
  type LoginPayload,
  type LoginVerificationPayload,
  type OtpLoginPayload,
  type OtpVerifyPayload,
  type RegisterPayload,
  type ResendCodePayload,
  type SendVerificationCodePayload,
  type SocialLoginPayload,
  type UpdateVerificationContactPayload,
} from "@/shared/api/auth";
import type { Role, User } from "@/shared/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  isFarmer: boolean;
  isManager: boolean;
  canSell: boolean;
  isBuyer: boolean;
  isBusinessOwner: boolean;
  isAdmin: boolean;
  isAssistant: boolean;
  isStaff: boolean;
  isApprovedAccount: boolean;
  isPendingApproval: boolean;
  isRejectedAccount: boolean;
  hasRole: (roles: Role | Role[]) => boolean;
  verifyInvitationCode: (code: string) => Promise<InvitationVerifyResponse>;
  login: (payload: LoginPayload) => Promise<AuthResponse>;
  register: (payload: RegisterPayload) => Promise<AuthResponse>;
  completeSocialProfile: (payload: CompleteSocialProfilePayload) => Promise<AuthResponse>;
  downgradeToFarmer: () => Promise<AuthResponse>;
  submitRegistration: () => Promise<AuthResponse>;
  socialLogin: (payload: SocialLoginPayload) => Promise<AuthResponse>;
  requestLoginCode: (payload: OtpLoginPayload) => Promise<AuthResponse>;
  sendVerificationCode: (payload: SendVerificationCodePayload) => Promise<AuthResponse>;
  updateVerificationContact: (payload: UpdateVerificationContactPayload) => Promise<AuthResponse>;
  verifyLoginChallenge: (payload: LoginVerificationPayload) => Promise<AuthResponse>;
  verifyOtpLogin: (payload: OtpVerifyPayload) => Promise<AuthResponse>;
  resendVerificationCode: (payload: ResendCodePayload) => Promise<AuthResponse>;
  logout: (options?: { forgetDevice?: boolean }) => Promise<void>;
  refresh: () => Promise<User | null>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isAccountApproved(user: User | null): boolean {
  if (!user) return false;
  return (
    user.verification === "approved" ||
    user.verification === "verified" ||
    user.seller_status === "approved"
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<User | null> => {
    try {
      const current = await meRequest();
      if (current.verification === "unverified") {
        setUser(null);
        return null;
      }
      setUser(current);
      return current;
    } catch {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(TOKEN_KEY);
      }
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const accountId = user?.id;
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    async function checkRole() {
      if (document.visibilityState === "hidden") return;
      try {
        const current = await meRequest();
        if (!active || current.id !== accountId) return;
        setUser((previous) => {
          if (previous?.id !== accountId) return previous;
          return previous.role === current.role &&
            previous.managed_branch_id === current.managed_branch_id &&
            previous.managed_branch_name === current.managed_branch_name &&
            previous.managed_branch_can_sell === current.managed_branch_can_sell &&
            previous.verification === current.verification &&
            previous.verification_reason === current.verification_reason &&
            previous.trust_badge === current.trust_badge &&
            previous.seller_status === current.seller_status &&
            previous.seller_rejection_reason === current.seller_rejection_reason &&
            previous.can_sell === current.can_sell &&
            previous.assigned_roles?.join() === current.assigned_roles?.join() &&
            previous.available_roles?.join() === current.available_roles?.join()
            ? previous
            : current;
        });
      } catch {
        // The next focus or interval retries transient connectivity failures.
      }
    }
    const timer = window.setInterval(checkRole, 15000);
    window.addEventListener("focus", checkRole);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkRole);
    };
  }, [accountId]);

  // Only populate the signed-in user once onboarding and verification are complete.
  const applyResponse = useCallback((response: AuthResponse): AuthResponse => {
    const isDraftOnboarding =
      response.onboarding_required === true ||
      response.verification_required === true ||
      response.user?.verification === "unverified";

    if (response.token && response.user && !isDraftOnboarding) {
      setUser(response.user);
    }
    return response;
  }, []);

  const verifyInvitationCode = useCallback(
    async (code: string) => verifyInvitationCodeRequest(code),
    [],
  );

  const login = useCallback(
    async (payload: LoginPayload) => applyResponse(await loginRequest(payload)),
    [applyResponse],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => applyResponse(await registerRequest(payload)),
    [applyResponse],
  );

  const completeSocialProfile = useCallback(
    async (payload: CompleteSocialProfilePayload) =>
      applyResponse(await completeSocialProfileRequest(payload)),
    [applyResponse],
  );

  const downgradeToFarmer = useCallback(
    async () => applyResponse(await downgradeToFarmerRequest()),
    [applyResponse],
  );

  const submitRegistration = useCallback(
    async () => applyResponse(await submitRegistrationRequest()),
    [applyResponse],
  );

  const socialLogin = useCallback(
    async (payload: SocialLoginPayload) => applyResponse(await socialLoginRequest(payload)),
    [applyResponse],
  );

  const requestLoginCode = useCallback(
    async (payload: OtpLoginPayload) => applyResponse(await requestOtpLogin(payload)),
    [applyResponse],
  );

  const sendVerificationCode = useCallback(
    async (payload: SendVerificationCodePayload) =>
      applyResponse(await sendRegistrationCodeRequest(payload)),
    [applyResponse],
  );

  const updateVerificationContact = useCallback(
    async (payload: UpdateVerificationContactPayload) =>
      applyResponse(await updateVerificationContactRequest(payload)),
    [applyResponse],
  );

  const submitVerification = useCallback(
    async (payload: LoginVerificationPayload) => applyResponse(await verifyLoginChallenge(payload)),
    [applyResponse],
  );

  const submitOtpLogin = useCallback(
    async (payload: OtpVerifyPayload) => applyResponse(await verifyOtpLogin(payload)),
    [applyResponse],
  );

  const resendCode = useCallback(
    async (payload: ResendCodePayload) => applyResponse(await resendVerificationCode(payload)),
    [applyResponse],
  );

  const logout = useCallback(async (options?: { forgetDevice?: boolean }) => {
    const forgetDevice = Boolean(options?.forgetDevice);
    try {
      await logoutRequest({ forgetDevice });
    } catch {
      // Local session is cleared even if the network call fails.
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_KEY);
      if (forgetDevice) {
        window.localStorage.removeItem(DEVICE_TOKEN_KEY);
      }
    }
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const approved = isAccountApproved(user);
    const hasManagedBranch = Boolean(user?.managed_branch_id);
    const isManager =
      (user?.role === "manager" && (hasManagedBranch || approved)) ||
      (user?.role === "farmer" && (approved || user.verification === "pending"));
    const canSell =
      user?.role === "admin"
        ? true
        : user?.role === "business_owner"
          ? approved
          : user?.role === "manager"
            ? hasManagedBranch
              ? Boolean(user.managed_branch_can_sell)
              : user.seller_status === "approved"
            : user?.role === "farmer"
              ? approved
              : false;

    return {
      user,
      loading,
      isAuthenticated: Boolean(user),
      isFarmer: user?.role === "farmer",
      isManager,
      canSell,
      isBuyer: user?.role === "buyer",
      isBusinessOwner: user?.role === "business_owner",
      isAdmin: user?.role === "admin",
      isAssistant: user?.role === "assistant",
      isStaff: user?.role === "admin" || user?.role === "assistant",
      isApprovedAccount: approved,
      isPendingApproval: user?.verification === "pending",
      isRejectedAccount: user?.verification === "rejected",
      hasRole: (roles) => {
        if (!user) return false;
        return Array.isArray(roles) ? roles.includes(user.role) : roles === user.role;
      },
      verifyInvitationCode,
      login,
      register,
      completeSocialProfile,
      downgradeToFarmer,
      submitRegistration,
      socialLogin,
      requestLoginCode,
      sendVerificationCode,
      updateVerificationContact,
      verifyLoginChallenge: submitVerification,
      verifyOtpLogin: submitOtpLogin,
      resendVerificationCode: resendCode,
      logout,
      refresh,
      setUser,
    };
  }, [
    user,
    loading,
    verifyInvitationCode,
    login,
    register,
    completeSocialProfile,
    downgradeToFarmer,
    submitRegistration,
    socialLogin,
    requestLoginCode,
    sendVerificationCode,
    updateVerificationContact,
    submitVerification,
    submitOtpLogin,
    resendCode,
    logout,
    refresh,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}