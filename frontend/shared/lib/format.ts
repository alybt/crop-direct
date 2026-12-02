import type { Numeric } from "@/shared/types";

export function num(value: Numeric): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function peso(value: Numeric, digits = 2): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(num(value));
}

export function compactPeso(value: Numeric): string {
  const amount = num(value);
  if (Math.abs(amount) >= 1_000_000) {
    return `₱${round(amount / 1_000_000, 1)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `₱${round(amount / 1_000, 1)}k`;
  }
  return peso(amount, 0);
}

export function kg(value: Numeric, digits = 1): string {
  return `${new Intl.NumberFormat("en-PH", {
    maximumFractionDigits: digits,
  }).format(num(value))} kg`;
}

export function plainNumber(value: Numeric, digits = 2): string {
  return new Intl.NumberFormat("en-PH", {
    maximumFractionDigits: digits,
  }).format(num(value));
}

export function percent(value: Numeric, digits = 1): string {
  return `${round(num(value), digits).toFixed(digits)}%`;
}

export function dateLabel(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function shortDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
  }).format(date);
}

export function dateTimeLabel(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function timeLabel(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function relativeTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (Math.abs(minutes) < 1) return "just now";
  if (Math.abs(minutes) < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return `${days}d ago`;
  return dateLabel(value);
}

export function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysInput(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function initials(first?: string | null, last?: string | null): string {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "CD";
}

export function displayName(
  user?: { first_name?: string; middle_name?: string | null; last_name?: string; full_name?: string } | null,
): string {
  if (!user) return "Unknown user";
  const name = user.first_name && user.last_name
    ? [user.first_name, user.middle_name, user.last_name].join(" ")
    : user.full_name?.trim() || [user.first_name, user.middle_name, user.last_name].join(" ");
  return name.trim().replace(/\s+/gu, " ");
}

export function titleCase(value?: string | null): string {
  if (!value) return "—";
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function gradeLabel(value?: string | null): string {
  const grade = (value ?? "").toLowerCase();
  if (grade === "good" || grade === "class a") return "Good · Grade 1";
  if (grade === "lo" || grade === "class b") return "LO · Grade 2";
  if (grade === "disregard" || grade === "class c") return "Disregard · Grade 3";
  return value || "Ungraded";
}

export function gradeTone(value?: string | null): "emerald" | "amber" | "stone" {
  const grade = (value ?? "").toLowerCase();
  if (grade === "good" || grade === "class a") return "emerald";
  if (grade === "lo" || grade === "class b") return "amber";
  return "stone";
}

export function initialsFromName(name?: string | null): string {
  if (!name) return "CD";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}
