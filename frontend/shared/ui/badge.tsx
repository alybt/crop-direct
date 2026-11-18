import { cn } from "@/shared/lib/cn";

type Tone = "emerald" | "amber" | "stone" | "red" | "blue" | "violet" | "mango";

const tones: Record<Tone, string> = {
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  stone: "bg-stone-100 text-stone-600 ring-stone-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  mango: "bg-mango-50 text-mango-800 ring-mango-200",
};

export function Badge({
  tone = "stone",
  className,
  children,
  dot = false,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export function ToneDot({ tone = "stone" }: { tone?: Tone }) {
  const colors: Record<Tone, string> = {
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    stone: "bg-stone-400",
    red: "bg-red-500",
    blue: "bg-blue-500",
    violet: "bg-violet-500",
    mango: "bg-mango-500",
  };
  return <span className={cn("inline-block h-2 w-2 rounded-full", colors[tone])} />;
}
