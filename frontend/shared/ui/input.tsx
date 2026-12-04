import { cn } from "@/shared/lib/cn";
import { ChevronDown } from "@/shared/ui/icons";

const fieldBase =
  "block w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm ring-1 ring-inset ring-stone-200 placeholder:text-stone-400 transition focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-stone-500";

export function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn("mb-1.5 block text-sm font-medium text-stone-700", className)} {...props}>
      {children}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      {label ? (
        <Label>
          {label}
          {required ? <span className="ml-0.5 text-red-500">*</span> : null}
        </Label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-stone-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldBase, className)} {...props} />;
}

export function Textarea({
  className,
  ref,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: React.Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={cn(fieldBase, "min-h-[90px] resize-y", className)} {...props} />;
}

export function Select({
  className,
  children,
  multiple,
  size,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const isDropdown = !multiple && (size ?? 1) <= 1;
  const control = (
    <select
      className={cn(
        fieldBase,
        isDropdown && "peer cursor-pointer appearance-none pe-10 forced-colors:appearance-auto",
        className,
      )}
      multiple={multiple}
      size={size}
      {...props}
    >
      {children}
    </select>
  );

  if (!isDropdown) return control;

  return (
    <span className="relative block">
      {control}
      <ChevronDown
        size={16}
        className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-stone-500 peer-disabled:text-stone-400 forced-colors:hidden"
      />
    </span>
  );
}

export function Checkbox({
  className,
  label,
  description,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-white p-3 transition hover:border-brand-300 hover:bg-brand-50/40">
      <input
        type="checkbox"
        className={cn(
          "mt-0.5 h-4 w-4 rounded border-stone-300 text-brand-700 focus:ring-brand-600",
          className,
        )}
        {...props}
      />
      <span>
        <span className="block text-sm font-medium text-stone-800">{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-stone-500">{description}</span> : null}
      </span>
    </label>
  );
}
