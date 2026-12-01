import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

const tones = {
  brand: "bg-brand-600",
  mango: "bg-mango-500",
  blue: "bg-blue-500",
  red: "bg-red-500",
  emerald: "bg-emerald-500",
  violet: "bg-violet-500",
};

export type ProgressTone = keyof typeof tones;

export type ProgressSegment = {
  /** Width of this slice, in percent of the whole bar. */
  value: number;
  tone: ProgressTone;
};

export function Progress({
  value,
  tone = "brand",
  className,
  label,
  showValue = false,
  segments,
}: {
  value: number;
  tone?: ProgressTone;
  className?: string;
  label?: ReactNode;
  showValue?: boolean;
  /** Optional stacked slices; replaces the single value bar when provided. */
  segments?: ProgressSegment[];
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const parts = segments?.length
    ? segments.map((segment) => ({
        value: Math.max(0, Math.min(100, segment.value)),
        tone: segment.tone,
      }))
    : [{ value: clamped, tone }];

  return (
    <div className={className}>
      {label || showValue ? (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          {label ? <span className="font-medium text-stone-600">{label}</span> : null}
          {showValue ? <span className="font-semibold text-stone-800">{Math.round(clamped)}%</span> : null}
        </div>
      ) : null}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-stone-100">
        {parts.map((part, index) => (
          <div
            key={index}
            className={cn("h-full transition-all duration-500", tones[part.tone])}
            style={{ width: `${part.value}%` }}
          />
        ))}
      </div>
    </div>
  );
}
