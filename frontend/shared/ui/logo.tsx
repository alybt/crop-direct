import { cn } from "@/shared/lib/cn";
import { Leaf } from "@/shared/ui/icons";

export function Logo({
  compact = false,
  className,
  light = false,
}: {
  compact?: boolean;
  className?: string;
  light?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm">
        <Leaf size={19} />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-mango-400 ring-2 ring-white" />
      </span>
      {!compact ? (
        <span className="leading-none">
          <span
            className={cn(
              "block text-[17px] font-bold tracking-tight",
              light ? "text-white" : "text-stone-900",
            )}
          >
            CropDirect
          </span>
          <span
            className={cn(
              "mt-1 block text-[10px] font-semibold uppercase tracking-[0.16em]",
              light ? "text-brand-200" : "text-brand-700",
            )}
          >
            Mango selling, made clear
          </span>
        </span>
      ) : null}
    </span>
  );
}
