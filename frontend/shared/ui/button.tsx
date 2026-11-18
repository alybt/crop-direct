"use client";

import { Loader } from "@/shared/ui/icons";
import {
  buttonClasses,
  type ButtonSize,
  type ButtonVariant,
} from "@/shared/ui/button-styles";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonClasses({ variant, size, className })}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader size={16} className="animate-spin" /> : null}
      {children}
    </button>
  );
}
