import type { Metadata } from "next";
import { BranchDetailView } from "@/features/branches";

export const instant = false;

export const metadata: Metadata = {
  title: "Branch details",
};

export default async function BranchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BranchDetailView branchId={Number(id)} />;
}
