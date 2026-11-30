import type { Metadata } from "next";
import { AuthShell, ResetPasswordForm } from "@/features/auth";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Set a new password for your CropDirect account."
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
