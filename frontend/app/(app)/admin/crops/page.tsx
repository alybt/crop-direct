import type { Metadata } from "next";
import { Suspense } from "react";
import { CropAdminTabs } from "./crop-admin-tabs";
import { PageLoading } from "@/shared/ui/spinner";

export const metadata: Metadata = { title: "Crop, Varieties, and Yields" };

export default function AdminCropsPage() {
  return (
    <Suspense fallback={<PageLoading label="Loading crop and yield tools..." />}>
      <CropAdminTabs />
    </Suspense>
  );
}
