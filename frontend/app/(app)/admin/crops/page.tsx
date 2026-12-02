import type { Metadata } from "next";
import { AdminCropsView } from "@/features/admin-crops";

export const metadata: Metadata = { title: "Crops & Varieties" };

export default function AdminCropsPage() {
  return <AdminCropsView />;
}
