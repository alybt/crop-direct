import type { Metadata } from "next";
import { VerificationsView } from "@/features/admin";

export const metadata: Metadata = {
  title: "Buyer verification",
};

export default function VerificationsPage() {
  return <VerificationsView />;
}
