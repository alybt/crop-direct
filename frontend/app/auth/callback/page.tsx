import type { Metadata } from "next";
import { AuthShell, SocialCallback } from "@/features/auth";

export const metadata: Metadata = {
  title: "Signing in",
};

export default function AuthCallbackPage() {
  return (
    <AuthShell title="Welcome" subtitle="Finishing your social sign-in with CropDirect.">
      <SocialCallback />
    </AuthShell>
  );
}