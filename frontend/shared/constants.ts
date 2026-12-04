import type { CropType, HarvestModel, Role, TrustBadge } from "@/shared/types";

export const ROLE_LABELS: Record<Role, string> = {
  assistant: "Admin Assistant",
  farmer: "Farmer / Seller",
  manager: "Branch Manager",
  buyer: "Buyer / Bidder",
  business_owner: "Business Owner",
  admin: "Administrator",
};

export const ROLE_SHORT_LABELS: Record<Role, string> = {
  assistant: "Assistant",
  farmer: "Farmer",
  manager: "Manager",
  buyer: "Buyer",
  business_owner: "Owner",
  admin: "Admin",
};

export const ROLE_TONES: Record<Role, "emerald" | "blue" | "mango" | "violet"> = {
  assistant: "blue",
  farmer: "emerald",
  manager: "mango",
  buyer: "blue",
  business_owner: "emerald",
  admin: "violet",
};

export const TRUST_BADGE_LABELS: Record<TrustBadge, string> = {
  id_verified: "ID Verified",
  business_verified: "Business Verified",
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
  "Drivers",
  "Tools & Equipment",
  "Water & Utilities",
  "Other Production Cost",
] as const;

/** How a crop yields produce across its production life. */
export const HARVEST_MODELS: readonly {
  value: HarvestModel;
  label: string;
  detail: string;
}[] = [
  {
    value: "periodic_harvest",
    label: "Periodic harvest",
    detail: "Distinct harvest windows per production cycle.",
  },
  {
    value: "continuous_harvest",
    label: "Continuous harvest",
    detail: "Produce is gathered repeatedly through the season.",
  },
  {
    value: "one_time",
    label: "One-time harvest",
    detail: "A single harvest ends the crop.",
  },
] as const;

export const HARVEST_MODEL_LABELS: Record<HarvestModel, string> = {
  periodic_harvest: "Periodic harvest",
  continuous_harvest: "Continuous harvest",
  one_time: "One-time harvest",
};

/** Broad produce types; `other` keeps the catalogue open to new crops. */
export const CROP_TYPES: readonly { value: CropType; label: string }[] = [
  { value: "fruit", label: "Fruit" },
  { value: "vegetable", label: "Vegetable" },
  { value: "root_crop", label: "Root crop" },
  { value: "grain", label: "Grain & cereal" },
  { value: "legume", label: "Legume" },
  { value: "herb_spice", label: "Herb & spice" },
  { value: "plantation", label: "Plantation crop" },
  { value: "other", label: "Other produce" },
] as const;

export const CROP_TYPE_LABELS: Record<CropType, string> = {
  fruit: "Fruit",
  vegetable: "Vegetable",
  root_crop: "Root crop",
  grain: "Grain & cereal",
  legume: "Legume",
  herb_spice: "Herb & spice",
  plantation: "Plantation crop",
  other: "Other produce",
};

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
  { value: "Good", label: "Good · Grade 1", description: "Premium, export-quality produce" },
  { value: "LO", label: "LO · Grade 2", description: "Local commercial grade" },
  { value: "Disregard", label: "Disregard · Grade 3", description: "Processing / reject grade" },
] as const;

/** Section 5.1 — Accepted valid IDs for all account types. */
export const VALID_ID_TYPES = [
  "Philippine National ID / Digital National ID",
  "Philippine Passport",
  "Driver's License",
  "Unified Multi-Purpose ID (UMID) / SSS Card",
  "Professional Regulation Commission (PRC) ID",
  "Postal Identity Card",
] as const;

/** Section 5.2 — Backup proof accepted when a user has no standard government ID. */
export const BACKUP_PROOF_TYPES = [
  "Barangay Certification",
  "Farmer Registration ID (e.g., RSBSA)",
  "Selfie Holding Supporting Document",
] as const;

export const DOCUMENT_TYPES = [
  ...VALID_ID_TYPES,
  "Business Permit",
  "DTI Certificate of Business Name Registration",
  "SEC Certificate & Articles",
  "CDA Certificate & Articles of Cooperation",
  "BIR Form 1901",
  "BIR Form 1903",
  "Barangay and Mayor's Permit",
  "Barangay Certification",
  "Farmer Registration ID (e.g., RSBSA)",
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

export type BusinessTypeOption = (typeof BUSINESS_TYPES)[number];

/** Section 4 — Registration number label changes with the selected business type. */
export const BUSINESS_REGISTRATION_LABELS: Record<string, string> = {
  "Sole Proprietorship": "DTI business name registration number",
  Partnership: "SEC registration number",
  Corporation: "SEC registration number",
  Cooperative: "CDA registration number",
  "Farm Group / Association": "SEC or CDA registration number",
  Other: "Registration number as shown on the document",
};

/** Section 5.3 — Required business papers per business type. */
export const BUSINESS_PAPER_REQUIREMENTS: Record<
  string,
  { agency: string; documents: string[] }
> = {
  "Sole Proprietorship": {
    agency: "DTI",
    documents: [
      "DTI Certificate of Business Name Registration",
      "BIR Form 1901",
      "Barangay and Mayor's Permit",
    ],
  },
  Partnership: {
    agency: "SEC",
    documents: [
      "SEC Certificate + Articles of Partnership",
      "BIR Form 1903",
      "Barangay and Mayor's Permit",
    ],
  },
  Corporation: {
    agency: "SEC",
    documents: [
      "SEC Certificate + Articles of Incorporation",
      "BIR Form 1903",
      "Barangay and Mayor's Permit",
    ],
  },
  Cooperative: {
    agency: "CDA",
    documents: [
      "CDA Certificate + Articles of Cooperation",
      "BIR Form 1903",
      "Barangay and Mayor's Permit",
    ],
  },
  "Farm Group / Association": {
    agency: "SEC / CDA",
    documents: [
      "SEC or CDA Registration Certificate",
      "BIR Form 1903",
      "Barangay and Mayor's Permit",
    ],
  },
  Other: {
    agency: "Government Registration",
    documents: [
      "Government Registration Certificate",
      "Barangay and Mayor's Permit",
    ],
  },
};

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

export const PAYMENT_TYPES = [
  "Downpayment",
  "Partial Payment",
  "Final Payment",
  "Interest",
] as const;

export const SELLER_STATUS_LABELS = {
  not_applied: "Not Applied",
  pending: "Pending Verification",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Revoked",
} as const;

export const PAYMENT_CHANNELS = ["Cash", "Bank Transfer", "GCash", "Maya", "Other E-Wallet"] as const;

export const INSTALLMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Balance",
  paid: "Paid",
  cancelled: "Cancelled",
};

export const INSTALLMENT_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  pending: "amber",
  paid: "emerald",
  cancelled: "stone",
};

/**
 * Common ways a buyer can settle a deal. A deal may agree to several of these
 * at once, so the labels are stored one per line in `deal.payment_terms`.
 */
export const PAYMENT_TERM_SCENARIOS = [
  {
    group: "Full payment",
    value: "full_before_delivery",
    label: "Full payment before delivery",
    description: "The buyer pays the full bill before any trip is delivered.",
  },
  {
    group: "Full payment",
    value: "full_on_delivery",
    label: "Full payment on delivery",
    description: "The buyer pays the full bill when delivery is accepted.",
  },
  {
    group: "Full payment",
    value: "full_after_inspection",
    label: "Full payment after inspection",
    description: "The buyer pays after sira/kulang deductions are confirmed.",
  },
  {
    group: "Downpayment + balance",
    value: "down_on_delivery",
    label: "Downpayment + balance on delivery",
    description: "A downpayment is made first; the rest is collected on delivery.",
  },
  {
    group: "Downpayment + balance",
    value: "down_after_inspection",
    label: "Downpayment + balance after inspection",
    description: "A downpayment is made first; the rest follows the inspected bill.",
  },
  {
    group: "Downpayment + balance",
    value: "half_down_half_delivery",
    label: "50% downpayment · 50% on delivery",
    description: "Half is paid up front and half when delivery is accepted.",
  },
  {
    group: "Downpayment + balance",
    value: "half_down_half_inspection",
    label: "50% downpayment · 50% after inspection",
    description: "Half is paid up front and half after deductions are confirmed.",
  },
  {
    group: "Downpayment + balance",
    value: "thirty_down_seventy_delivery",
    label: "30% downpayment · 70% on delivery",
    description: "A smaller downpayment with the balance due on delivery.",
  },
  {
    group: "Downpayment + balance",
    value: "thirty_down_seventy_days",
    label: "30% downpayment · 70% in 30 days",
    description: "A smaller downpayment with the balance due after 30 days.",
  },
  {
    group: "Downpayment + balance",
    value: "twenty_down_eighty_days",
    label: "20% downpayment · 80% in 30 days",
    description: "Most of the bill is paid within 30 days of the deal.",
  },
  {
    group: "Installments",
    value: "down_plus_installments",
    label: "Downpayment + balance in installments",
    description: "A downpayment is followed by dated installment payments.",
  },
  {
    group: "Installments",
    value: "installments_only",
    label: "Installments only (no downpayment)",
    description: "The whole bill is split into dated installments.",
  },
  {
    group: "Installments",
    value: "monthly_installments",
    label: "Equal monthly installments",
    description: "The balance is split into the same amount each month.",
  },
  {
    group: "Per delivery",
    value: "per_trip",
    label: "Pay per delivered trip",
    description: "Each accepted delivery trip is paid separately.",
  },
  {
    group: "Per delivery",
    value: "balance_on_credit",
    label: "Balance on credit after delivery",
    description: "Delivery is accepted first; the buyer settles the bill later.",
  },
] as const;

export const PAYMENT_TERMS_PRESETS = PAYMENT_TERM_SCENARIOS.map((scenario) => scenario.label);

/** Null/recorded payments are manual. PayRex uses the remaining statuses. */
export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending_confirmation: "Awaiting verification",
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
  accepted: "Awarded",
  lost: "Lost the Bid",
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
  returned: "Rejected / Returned lot",
};

export const VERIFICATION_LABELS: Record<string, string> = {
  approved: "Approved",
  verified: "Verified",
  pending: "Pending approval",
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
  returned: "red",
};

export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  planned: "Planned",
  in_transit: "In transit",
  arrived: "Arrived at center",
  inspected: "Inspected",
  returned: "Returned",
};

export const DELIVERY_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  planned: "stone",
  in_transit: "blue",
  arrived: "amber",
  inspected: "emerald",
  returned: "red",
};

export const OFFER_STATUS_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  pending: "amber",
  accepted: "emerald",
  lost: "red",
  rejected: "red",
  withdrawn: "stone",
  expired: "stone",
  cancelled: "stone",
};

export const VERIFICATION_TONES: Record<
  string,
  "emerald" | "amber" | "stone" | "red" | "blue" | "violet"
> = {
  approved: "emerald",
  verified: "emerald",
  pending: "amber",
  rejected: "red",
  unverified: "stone",
};

export const DEMO_ACCOUNTS = [
  {
    role: "Admin Assistant",
    email: "assistant@cropdirect.ph",
    password: "password123",
    note: "Review verifications and care for ordinary accounts",
  },
  {
    role: "Manager",
    email: "manager@cropdirect.ph",
    password: "password123",
    note: "Seeded crop cycle, harvest, offers and deals",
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
    note: "Verify accounts and approve discounts",
  },
] as const;

export const APP_NAME = "CropDirect";
export const APP_TAGLINE = "Crop selling, made clear.";

/**
 * Starter yield-per-plant ranges (kg per mature plant, per cycle). They are only
 * used when the manager has no completed harvest on record for that crop, and the
 * UI labels them as a reference rather than a prediction. Matching is a
 * case-insensitive "crop name contains keyword" check. Replace or extend these
 * with agronomist-verified figures as more crops are onboarded.
 */
export const YIELD_PER_PLANT_REFERENCE: readonly {
  keyword: string;
  label: string;
  lowKg: number;
  highKg: number;
}[] = [
  { keyword: "mango", label: "Mango tree", lowKg: 100, highKg: 150 },
];

/** Cycle statuses whose harvest is complete enough to learn a yield-per-plant from. */
export const YIELD_HISTORY_STATUSES: readonly string[] = ["ended", "harvested", "archived"];