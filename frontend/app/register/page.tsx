import type { Metadata } from "next";
import { AuthShell, RegisterForm } from "@/features/auth";

export const metadata: Metadata = {
  title: "Create account",
};

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Join as a mango manager or a verified buyer. Set up takes less than two minutes."
    >
      <RegisterForm />
    </AuthShell>
  );
}
