"use client";

import { cn } from "@/shared/lib/cn";

export interface TabItem {
  value: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  value,
  onChange,
  className,
  variant = "pill",
}: {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  variant?: "pill" | "underline";
}) {
  return (
    <div
      className={cn(
        variant === "underline"
          ? "flex flex-wrap gap-5"
          : "flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1",
        className,
      )}
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={cn(
            variant === "underline"
              ? "inline-flex items-center gap-1.5 border-b-2 px-1 pb-3 pt-2 text-sm font-semibold transition"
              : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
            variant === "underline"
              ? value === item.value
                ? "border-brand-600 text-stone-900"
                : "border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-800"
              : value === item.value
                ? "bg-white text-stone-900 shadow-sm"
                : "text-stone-500 hover:text-stone-800",
          )}
        >
          {item.label}
          {typeof item.count === "number" ? (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px]",
                value === item.value ? "bg-brand-100 text-brand-800" : "bg-stone-200 text-stone-600",
              )}
            >
              {item.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
