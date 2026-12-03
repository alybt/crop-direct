"use client";

import { EmptyState } from "@/shared/ui/empty-state";
import { Calendar } from "@/shared/ui/icons";

export function CycleRequired() {
  return (
    <EmptyState
      icon={<Calendar size={22} />}
      title="No active cycle to display"
      description="There is no ongoing production cycle right now."
    />
  );
}
