import { Suspense } from "react";
import type { Metadata } from "next";
import { AnalyticsView } from "@/features/analytics";

export const metadata: Metadata = {
  title: "Financial analytics",
};

export default function AnalyticsPage() {
  return <Suspense fallback={null}><AnalyticsView /></Suspense>;
}
