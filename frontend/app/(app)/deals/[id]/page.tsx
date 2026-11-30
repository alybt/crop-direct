import type { Metadata } from "next";
import { Suspense } from "react";
import { DealDetailView } from "@/features/deals";

export const metadata: Metadata = {
  title: "Deal details",
};

async function DealPageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealDetailView dealId={Number(id)} />;
}

export default function DealPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading deal…</div>}>
      <DealPageContent params={params} />
    </Suspense>
  );
}
