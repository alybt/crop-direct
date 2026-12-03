import type { Metadata } from "next";
import { AdminBusinessDetailView } from "@/features/admin";

export const instant = false;

export const metadata: Metadata = {
  title: "Business details",
};

export default async function AdminBusinessDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminBusinessDetailView businessId={Number(id)} />;
}
