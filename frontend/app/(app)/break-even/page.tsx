import type { Metadata } from "next";
import { BreakEvenView } from "@/features/break-even";

export const metadata: Metadata = {
  title: "Break-even calculator",
};

export default function BreakEvenPage() {
  return <BreakEvenView />;
}
