import type { Role } from "@/shared/types";

export const ROLE_LABELS: Record<Role, string> = {
  manager: "Manager / Seller",
  buyer: "Buyer / Bidder",
  admin: "Administrator",
};

export const ROLE_SHORT_LABELS: Record<Role, string> = {
  manager: "Manager",
  buyer: "Buyer",
  admin: "Admin",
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

export const PAYMENT_TYPES = ["Downpayment", "Partial Payment", "Final Payment"] as const;

export const SELLER_STATUS_LABELS = {
  not_applied: "Not Applied",
  pending: "Pending Verification",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Revoked",
} as const;

export const PAYMENT_CHANNELS = ["Cash", "Bank Transfer", "GCash", "Maya", "Other E-Wallet"] as const;

export const OFFER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  accepted: "Awarded",
  lost: "Lost the Bid",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  expired: "Expired",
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
  lost: "red",
  rejected: "red",
  withdrawn: "stone",
  expired: "stone",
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
    role: "Admin",
    email: "admin@cropdirect.ph",
    password: "password123",
    note: "Verify buyers and approve discounts",
  },
] as const;

export const APP_NAME = "CropDirect";
export const APP_TAGLINE = "Mango selling, made clear.";
