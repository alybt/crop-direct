import type { Metadata } from "next";
import { PuhunanView } from "@/features/puhunan";

export const metadata: Metadata = {
  title: "Puhunan tracker",
};

export default function PuhunanPage() {
  return <PuhunanView />;
}
