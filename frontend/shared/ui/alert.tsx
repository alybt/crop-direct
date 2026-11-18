import { cn } from "@/shared/lib/cn";
import { AlertTriangle, CheckCircle, Info, X } from "@/shared/ui/icons";

type Tone = "info" | "success" | "warning" | "error";

const styles: Record<Tone, { wrap: string; icon: string; Icon: typeof Info }> = {
  info: {
    wrap: "border-blue-200 bg-blue-50 text-blue-900",
    icon: "text-blue-600",
    Icon: Info,
  },
  success: {
    wrap: "border-emerald-200 bg-emerald-50 text-emerald-900",
    icon: "text-emerald-600",
    Icon: CheckCircle,
  },
  warning: {
    wrap: "border-amber-200 bg-amber-50 text-amber-900",
    icon: "text-amber-600",
    Icon: AlertTriangle,
  },
  error: {
    wrap: "border-red-200 bg-red-50 text-red-900",
    icon: "text-red-600",
    Icon: X,
  },
};

export function Alert({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const style = styles[tone];
  const Icon = style.Icon;
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border p-3.5 text-sm", style.wrap, className)}>
      <Icon size={18} className={cn("mt-0.5 shrink-0", style.icon)} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn("leading-6", title ? "mt-0.5" : "")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
