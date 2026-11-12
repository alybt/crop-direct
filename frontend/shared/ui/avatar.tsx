import { cn } from "@/shared/lib/cn";
import { initials } from "@/shared/lib/format";

export function Avatar({
  first,
  last,
  name,
  size = "md",
  className,
}: {
  first?: string | null;
  last?: string | null;
  name?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const sizes = {
    xs: "h-7 w-7 text-[10px]",
    sm: "h-9 w-9 text-xs",
    md: "h-11 w-11 text-sm",
    lg: "h-16 w-16 text-lg",
  };
  const text = name
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : initials(first, last);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-800 ring-2 ring-white",
        sizes[size],
        className,
      )}
    >
      {text}
    </span>
  );
}
