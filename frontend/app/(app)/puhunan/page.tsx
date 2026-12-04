import { Suspense } from "react";
import type { Metadata } from "next";
import { PuhunanView } from "@/features/puhunan";

export const metadata: Metadata = {
  title: "Puhunan tracker",
};

export default function PuhunanPage() {
  return <Suspense fallback={null}><PuhunanView /></Suspense>;
}
