import { cn } from "@/shared/lib/cn";
import { Leaf } from "@/shared/ui/icons";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-200 bg-stone-50/50 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        {icon ?? <Leaf size={22} />}
      </div>
      <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-6 text-stone-500">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
