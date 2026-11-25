import type { Role } from "@/shared/types";

export const ROLE_LABELS: Record<Role, string> = {
  manager: "Manager / Seller",
  buyer: "Buyer / Bidder",
  business_owner: "Business Owner",
  admin: "Administrator",
};

export const ROLE_SHORT_LABELS: Record<Role, string> = {
  manager: "Manager",
  buyer: "Buyer",
  business_owner: "Owner",
  admin: "Admin",
};

export const ROLE_TONES: Record<Role, "emerald" | "blue" | "mango" | "violet"> = {
  manager: "mango",
  buyer: "blue",
  business_owner: "emerald",
  admin: "violet",
};

export const EXPENSE_CATEGORIES = [
  "Fertilizer & Soil Nutrients",
  "Flower Inducer & Foliar",
  "Pest & Disease Control",
  "Fruit Bagging Materials",
  "Labor — Pruning & Spraying",
  "Labor — Harvesting",
  "Harvester Meals & Snacks",
  "Crates, Sacks & Hauling",
  "Fuel & Transport",
  "Tools & Equipment",
  "Water & Utilities",
  "Other Production Cost",
] as const;

/** Timeline stages adapted from the Mango Group Sibugay reference. */
export const CYCLE_STAGES = [
  { value: "planning", label: "Planning", detail: "Budget check, approval, water availability" },
  { value: "flowering", label: "Flowering", detail: "Day 0–3 · inducer and daily monitoring" },
  { value: "fruit_development", label: "Fruit development", detail: "Day 3–42/45 · weekly spraying" },
  { value: "bagging", label: "Bagging", detail: "Day 45 · fruits bagged" },
  { value: "maintenance", label: "Maintenance", detail: "Day 45 to harvest · weekly monitoring" },
  { value: "harvest", label: "Harvest", detail: "~Day 105 · 4-day harvest, sorting, hauling" },
] as const;

export const EXPENSE_STAGES = [
  { value: "planning", label: "Planning" },
  { value: "flowering", label: "Flowering stage" },
  { value: "fruit_development", label: "Fruit development" },
  { value: "pre_bagging", label: "Pre-bagging" },
  { value: "bagging", label: "Bagging stage" },
  { value: "maintenance", label: "Maintenance" },
  { value: "harvest", label: "Harvest" },
  { value: "whole_cycle", label: "Whole cycle" },
] as const;

export function stageLabel(value?: string | null): string {
  return (
    [...EXPENSE_STAGES, ...CYCLE_STAGES].find((stage) => stage.value === value)?.label ??
    (value ? value.replace(/_/g, " ") : "Unstaged")
  );
}

export const GRADES = [
  { value: "Good", label: "Good · Grade 1", description: "Premium, export-quality fruit" },
  { value: "LO", label: "LO · Grade 2", description: "Local commercial grade" },
  { value: "Disregard", label: "Disregard · Grade 3", description: "Processing / reject grade" },
] as const;

export const DOCUMENT_TYPES = [
  "Government ID",
  "Business Permit",
  "DTI Business Registration",
  "Barangay Certificate",
  "Other Supporting Document",
] as const;

export const BUSINESS_TYPES = [
  "Sole Proprietorship",
  "Partnership",
  "Corporation",
  "Cooperative",
  "Farm Group / Association",
  "Other",
] as const;

export const PH_REGIONS = [
  "NCR — National Capital Region",
  "CAR — Cordillera Administrative Region",
  "Region I — Ilocos",
  "Region II — Cagayan Valley",
  "Region III — Central Luzon",
  "Region IV-A — CALABARZON",
  "Region IV-B — MIMAROPA",
  "Region V — Bicol",
  "Region VI — Western Visayas",
  "Region VII — Central Visayas",
  "Region VIII — Eastern Visayas",
  "Region IX — Zamboanga Peninsula",
  "Region X — Northern Mindanao",
  "Region XI — Davao",
  "Region XII — SOCCSKSARGEN",
  "Region XIII — Caraga",
  "BARMM — Bangsamoro",
  "NIR — Negros Island Region",
] as const;

export const PAYMENT_TYPES = ["Downpayment", "Partial Payment", "Final Payment"] as const;

export const PAYMENT_CHANNELS = ["Cash", "Bank Transfer", "GCash", "Maya", "Other E-Wallet"] as const;

/** Null/recorded payments are manual. PayRex uses the remaining statuses. */
export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  recorded: "Recorded",
  pending: "Awaiting payment",
  succeeded: "Paid via PayRex",
  expired: "Checkout expired",
  failed: "Payment failed",
};

export const PAYMENT_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  recorded: "stone",
  pending: "amber",
  succeeded: "emerald",
  expired: "stone",
  failed: "red",
};

export const REFUND_STATUS_LABELS: Record<string, string> = {
  requested: "Refund requested",
  refunded: "Refunded",
};

export const REFUND_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  requested: "amber",
  refunded: "emerald",
};

export const OFFER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  expired: "Expired",
  cancelled: "Cancelled",
};

export const DEAL_STATUS_LABELS: Record<string, string> = {
  pending_downpayment: "Awaiting downpayment",
  buyer_confirmed: "Buyer confirmed",
  discount_pending: "Price change recorded",
  discount_approved: "New price applied",
  discount_rejected: "Price change declined",
  locked: "Locked · Downpayment settled",
  in_transit: "In transit",
  at_center: "Arrived at the center",
  checking: "Checking the goods",
  inspected: "Checked by the bidder",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const VERIFICATION_LABELS: Record<string, string> = {
  verified: "Verified",
  pending: "Pending review",
  rejected: "Rejected",
  unverified: "Not submitted",
};

export const CYCLE_STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  ongoing: "Ongoing",
  active: "Ongoing",
  harvested: "Harvested",
  ended: "Ended",
  completed: "Ended",
  archived: "Archived",
};

export const CYCLE_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  planning: "blue",
  ongoing: "emerald",
  active: "emerald",
  harvested: "amber",
  ended: "stone",
  completed: "stone",
  archived: "stone",
};

export const DEAL_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  pending_downpayment: "amber",
  buyer_confirmed: "blue",
  discount_pending: "violet",
  discount_approved: "emerald",
  discount_rejected: "red",
  locked: "emerald",
  in_transit: "blue",
  at_center: "amber",
  checking: "blue",
  inspected: "violet",
  completed: "emerald",
  cancelled: "stone",
};

export const OFFER_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  pending: "amber",
  accepted: "emerald",
  rejected: "red",
  withdrawn: "stone",
  expired: "stone",
  cancelled: "stone",
};

export const VERIFICATION_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  verified: "emerald",
  pending: "amber",
  rejected: "red",
  unverified: "stone",
};

export const DEMO_ACCOUNTS = [
  {
    role: "Manager",
    email: "manager@cropdirect.ph",
    password: "password123",
    note: "Seeded mango cycle, harvest, offers and deals",
  },
  {
    role: "Buyer",
    email: "buyer@cropdirect.ph",
    password: "password123",
    note: "Browse listings and submit private offers",
  },
  {
    role: "Business Owner",
    email: "owner@cropdirect.ph",
    password: "password123",
    note: "Manage branches and assign managers",
  },
  {
    role: "Admin",
    email: "admin@cropdirect.ph",
    password: "password123",
    note: "Verify buyers and approve discounts",
  },
] as const;

export const APP_NAME = "CropDirect";
export const APP_TAGLINE = "Mango selling, made clear.";
