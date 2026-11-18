import type { Metadata } from "next";
import { AuthShell, LoginForm } from "@/features/auth";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to track your puhunan, compare offers, and manage mango deals."
    >
      <LoginForm />
    </AuthShell>
  );
}
