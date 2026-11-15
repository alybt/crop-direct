import type { Metadata } from "next";
import { DealDetailView } from "@/features/deals";

export const metadata: Metadata = {
  title: "Deal details",
};

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealDetailView dealId={Number(id)} />;
}
