import type { Metadata } from "next";
import { HarvestView } from "@/features/harvest";

export const metadata: Metadata = {
  title: "Harvest & stock",
};

export default function HarvestPage() {
  return <HarvestView />;
}
