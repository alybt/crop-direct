import { cn } from "@/shared/lib/cn";
import { TrendingDown, TrendingUp } from "@/shared/ui/icons";

export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  tone = "brand",
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  trend?: { value: string; positive?: boolean };
  tone?: "brand" | "mango" | "blue" | "violet" | "stone" | "emerald" | "amber";
  className?: string;
}) {
  const iconTones = {
    brand: "bg-brand-50 text-brand-700 ring-brand-100",
    mango: "bg-mango-50 text-mango-700 ring-mango-100",
    blue: "bg-blue-50 text-blue-700 ring-blue-100",
    violet: "bg-violet-50 text-violet-700 ring-violet-100",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
    stone: "bg-stone-100 text-stone-600 ring-stone-200",
  };

  return (
    <div
      className={cn(
        "rounded-2xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-stone-500">{label}</p>
        {icon ? (
          <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl ring-1", iconTones[tone])}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-stone-900">{value}</p>
      <div className="mt-2 flex items-center gap-2">
        {trend ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
              trend.positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700",
            )}
          >
            {trend.positive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend.value}
          </span>
        ) : null}
        {hint ? <p className="text-xs text-stone-500">{hint}</p> : null}
      </div>
    </div>
  );
}
