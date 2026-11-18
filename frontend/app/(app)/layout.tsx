import { Suspense } from "react";
import { AppShell } from "@/shared/layout/app-shell";
import { PageLoading } from "@/shared/ui/spinner";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <PageLoading label="Preparing your farm workspace…" />
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
