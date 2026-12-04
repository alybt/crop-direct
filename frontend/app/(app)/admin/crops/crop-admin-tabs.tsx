"use client";

import { useSearchParams } from "next/navigation";
import { AdminCropsView } from "@/features/admin-crops";
import { HarvestYieldReferencesView, ProductionTemplatesView } from "@/features/admin";

export function CropAdminTabs() {
  const searchParams = useSearchParams();
  const mainTab = searchParams.get("main");
  const cropTab = searchParams.get("crop");
  const yieldTab = searchParams.get("yield");

  return (
    <AdminCropsView
      initialMainTab={mainTab === "yields" ? "yields" : "crop"}
      initialCropTab={
        cropTab === "varieties" || cropTab === "categories"
          ? cropTab
          : "crops"
      }
      initialYieldTab={
        yieldTab === "models" || yieldTab === "templates" ? yieldTab : "prediction"
      }
      productionTemplatesContent={<ProductionTemplatesView embedded />}
      yieldPredictionContent={<HarvestYieldReferencesView embedded />}
    />
  );
}
