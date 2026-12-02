import type { Metadata } from "next";
import { BusinessView } from "@/features/business";

export const metadata: Metadata = {
  title: "Business",
};

export default function BusinessPage() {
  return <BusinessView />;
}
