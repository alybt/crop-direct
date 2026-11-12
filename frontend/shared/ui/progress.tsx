import { cn } from "@/shared/lib/cn";

const tones = {
  brand: "bg-brand-600",
  mango: "bg-mango-500",
  blue: "bg-blue-500",
  red: "bg-red-500",
  emerald: "bg-emerald-500",
  violet: "bg-violet-500",
};

export function Progress({
  value,
  tone = "brand",
  className,
  label,
  showValue = false,
}: {
  value: number;
  tone?: keyof typeof tones;
  className?: string;
  label?: string;
  showValue?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={className}>
      {label || showValue ? (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          {label ? <span className="font-medium text-stone-600">{label}</span> : null}
          {showValue ? <span className="font-semibold text-stone-800">{Math.round(clamped)}%</span> : null}
        </div>
      ) : null}
      <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className={cn("h-full rounded-full transition-all duration-500", tones[tone])}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
