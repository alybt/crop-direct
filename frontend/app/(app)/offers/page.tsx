import { Suspense } from "react";
import type { Metadata } from "next";
import { OffersView } from "@/features/offers";

export const metadata: Metadata = {
  title: "Offers",
};

export default function OffersPage() {
  return <Suspense fallback={null}><OffersView /></Suspense>;
}
