import type { Metadata } from "next";
import { DiscountsView } from "@/features/admin";

export const metadata: Metadata = {
  title: "Discount approvals",
};

export default function DiscountsPage() {
  return <DiscountsView />;
}
