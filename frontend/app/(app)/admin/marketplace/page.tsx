import type { Metadata } from "next";
import { AdminMarketplaceView } from "@/features/admin";

export const metadata: Metadata = {
  title: "Marketplace Operations",
};

export default function AdminMarketplacePage() {
  return <AdminMarketplaceView />;
}
