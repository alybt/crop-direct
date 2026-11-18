import { cn } from "@/shared/lib/cn";
import { Loader } from "@/shared/ui/icons";

export function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return <Loader size={size} className={cn("animate-spin text-brand-700", className)} />;
}

export function PageLoading({ label = "Loading CropDirect…" }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-stone-500">
      <Spinner size={28} />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
