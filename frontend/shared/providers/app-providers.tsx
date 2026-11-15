"use client";

import { AuthProvider } from "@/shared/providers/auth-provider";
import { ToastProvider } from "@/shared/providers/toast-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  );
}
