"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { TOKEN_KEY } from "@/shared/api/client";
import {
  DEVICE_TOKEN_KEY,
  loginRequest,
  logoutRequest,
  meRequest,
  registerRequest,
  requestOtpLogin,
  resendVerificationCode,
  socialLoginRequest,
  verifyLoginChallenge,
  verifyOtpLogin,
  type AuthResponse,
  type LoginPayload,
  type LoginVerificationPayload,
  type OtpLoginPayload,
  type OtpVerifyPayload,
  type RegisterPayload,
  type ResendCodePayload,
  type SocialLoginPayload,
} from "@/shared/api/auth";
import type { Role, User } from "@/shared/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  isManager: boolean;
  isBuyer: boolean;
  isBusinessOwner: boolean;
  isAdmin: boolean;
  isAssistant: boolean;
  isStaff: boolean;
  hasRole: (roles: Role | Role[]) => boolean;
  login: (payload: LoginPayload) => Promise<AuthResponse>;
  register: (payload: RegisterPayload) => Promise<AuthResponse>;
  socialLogin: (payload: SocialLoginPayload) => Promise<AuthResponse>;
  requestLoginCode: (payload: OtpLoginPayload) => Promise<AuthResponse>;
  verifyLoginChallenge: (payload: LoginVerificationPayload) => Promise<AuthResponse>;
  verifyOtpLogin: (payload: OtpVerifyPayload) => Promise<AuthResponse>;
  resendVerificationCode: (payload: ResendCodePayload) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  refresh: () => Promise<User | null>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<User | null> => {
    try {
      const current = await meRequest();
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

  useEffect(() => {
    if (!user) return;
    const accountId = user.id;
    let active = true;
    async function checkRole() {
      if (document.visibilityState === "hidden") return;
      try {
        const current = await meRequest();
        if (!active || current.id !== accountId) return;
        setUser((previous) => {
          if (previous?.id !== accountId) return previous;
          return previous.role === current.role && previous.seller_status === current.seller_status
            && previous.seller_rejection_reason === current.seller_rejection_reason
            && previous.assigned_roles?.join() === current.assigned_roles?.join()
            && previous.available_roles?.join() === current.available_roles?.join()
            && previous.can_sell === current.can_sell ? previous : current;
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
  }, [user?.id, user?.role, user?.seller_status]);

  // A token is only stored by the API layer once verification is complete.
  const applyResponse = useCallback((response: AuthResponse): AuthResponse => {
    if (response.token && response.user) {
      setUser(response.user);
    }
    return response;
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => applyResponse(await loginRequest(payload)),
    [applyResponse],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => applyResponse(await registerRequest(payload)),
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

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Local session is cleared even if the network call fails.
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(DEVICE_TOKEN_KEY);
    }
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isManager: user?.role === "manager" && Boolean(user.can_sell || user.seller_status === "approved"),
      isBuyer: user?.role === "buyer",
      isBusinessOwner: user?.role === "business_owner",
      isAdmin: user?.role === "admin",
      isAssistant: user?.role === "assistant",
      isStaff: user?.role === "admin" || user?.role === "assistant",
      hasRole: (roles) => {
        if (!user) return false;
        return Array.isArray(roles) ? roles.includes(user.role) : roles === user.role;
      },
      login,
      register,
      socialLogin,
      requestLoginCode,
      verifyLoginChallenge: submitVerification,
      verifyOtpLogin: submitOtpLogin,
      resendVerificationCode: resendCode,
      logout,
      refresh,
      setUser,
    }),
    [user, loading, login, register, socialLogin, requestLoginCode, submitVerification, submitOtpLogin, resendCode, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
