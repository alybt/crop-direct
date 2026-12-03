import type { Metadata } from "next";
import { HarvestYieldReferencesView } from "@/features/admin";
import { AdminCropsView } from "@/features/admin-crops";

export const metadata: Metadata = { title: "Crops & Varieties" };

export default function AdminCropsPage() {
  return <AdminCropsView yieldReferences={<HarvestYieldReferencesView embedded />} />;
}
