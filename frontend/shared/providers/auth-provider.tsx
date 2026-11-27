"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { TOKEN_KEY } from "@/shared/api/client";
import {
  loginRequest,
  logoutRequest,
  meRequest,
  registerRequest,
  type LoginPayload,
  type RegisterPayload,
} from "@/shared/api/auth";
import type { Role, User } from "@/shared/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  isManager: boolean;
  isBuyer: boolean;
  isAdmin: boolean;
  hasRole: (roles: Role | Role[]) => boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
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
            && previous.assigned_roles?.join() === current.assigned_roles?.join() ? previous : current;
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

  const login = useCallback(async (payload: LoginPayload) => {
    const response = await loginRequest(payload);
    setUser(response.user);
    return response.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const response = await registerRequest(payload);
    setUser(response.user);
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Local session is cleared even if the network call fails.
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_KEY);
    }
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isManager: user?.role === "manager" && user.seller_status === "approved",
      isBuyer: user?.role === "buyer",
      isAdmin: user?.role === "admin",
      hasRole: (roles) => {
        if (!user) return false;
        return Array.isArray(roles) ? roles.includes(user.role) : roles === user.role;
      },
      login,
      register,
      logout,
      refresh,
      setUser,
    }),
    [user, loading, login, register, logout, refresh],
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
