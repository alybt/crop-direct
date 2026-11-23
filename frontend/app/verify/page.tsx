import type { Metadata } from "next";
import { AuthShell, VerifyForm } from "@/features/auth";

export const metadata: Metadata = {
  title: "Verify your account",
};

export default function VerifyPage() {
  return (
    <AuthShell
      title="Verify it's you"
      subtitle="Enter the one-time codes sent to your email and phone to finish signing in."
    >
      <VerifyForm />
    </AuthShell>
  );
}
