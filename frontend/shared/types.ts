export type Role = "admin" | "manager" | "buyer";
export type SellerStatus = "not_applied" | "pending" | "approved" | "rejected" | "revoked";

export type Numeric = number | string | null | undefined;

export interface User {
  id: number;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  email: string;
  role: Role;
  primary_role?: Role;
  active_role?: Role;
  assigned_roles?: Role[];
  seller_status?: SellerStatus;
  seller_rejection_reason?: string | null;
  verification?: string | null;
  full_name?: string;
  documents?: DocumentRecord[];
}

export interface SellerApplication {
  user_id: number;
  user: Pick<User, "first_name" | "last_name" | "email">;
  status: Exclude<SellerStatus, "not_applied">;
  document_type?: string | null;
  has_document: boolean;
  reason?: string | null;
}

export interface DocumentRecord {
  id: number;
  user_id: number;
  document_type: string;
  status?: string | null;
  verified_at?: string | null;
  user?: User;
}

export interface Crop {
  id: number;
  crop_name: string;
  cycles?: Cycle[];
}

export interface CycleCalculator {
  id: number;
  cycle_id: number;
  desired_profit?: Numeric;
  expected_yield_kg?: Numeric;
  target_selling_price_per_kg?: Numeric;
  projected_roi_percentage?: Numeric;
  created_at?: string | null;
  cycle?: Cycle;
}

export interface Cycle {
  id: number;
  crop_id: number;
  farmer_id: number;
  tree_count?: Numeric;
  total_puhunan?: Numeric;
  status?: string | null;
  target_profit?: Numeric;
  date_from?: string | null;
  date_to?: string | null;
  duration_days?: number | null;
  crop?: Crop;
  farmer?: User;
  calculator?: CycleCalculator | null;
  expenses?: Expense[];
  results?: ResultRecord[];
  stocks?: Stock[];
}

export interface Worker {
  id: number;
  name: string;
  first_name?: string | null;
  last_name?: string | null;
  salary?: Numeric;
  expenses_count?: number;
  expenses?: Expense[];
}

export interface Expense {
  id: number;
  cycle_id: number;
  category?: string | null;
  worker_id?: number | null;
  amount: Numeric;
  expense_date?: string | null;
  input_date?: string | null;
  cycle?: Cycle;
  worker?: Worker | null;
}

export interface ResultRecord {
  id: number;
  cycle_id: number;
  total_revenue?: Numeric;
  total_transport_cost?: Numeric;
  final_net_profit?: Numeric;
  cycle?: Cycle;
}

export interface LocalBuy {
  id: number;
  stock_id: number;
  quantity?: Numeric;
  price_per_kg?: Numeric;
  stock?: Stock;
}

export interface Stock {
  id: number;
  cycle_id: number;
  quantity_harvested_kg?: Numeric;
  quantity_remaining_kg?: Numeric;
  quality_grade?: string | null;
  cycle?: Cycle;
  listings?: Listing[];
  local_buys?: LocalBuy[];
}

export interface Listing {
  id: number;
  stock_id: number;
  quantity_kg?: Numeric;
  asking_price_per_kg?: Numeric;
  is_transportation_avail?: boolean | null;
  status?: string | null;
  bidding_closed?: boolean;
  stock?: Stock;
  offers?: Offer[];
}

export interface Offer {
  id: number;
  buyer_id: number;
  listing_id: number;
  offered_price_per_kg?: Numeric;
  valid_until?: string | null;
  status?: string | null;
  verification?: string | null;
  buyer?: User;
  listing?: Listing;
  deals?: Deal[];
}

export interface Adjustment {
  id: number;
  deal_id: number;
  original_price?: Numeric;
  revised_price?: Numeric;
  reason?: string | null;
  deal?: Deal;
}

export interface DealInspection {
  id: number;
  deal_id: number;
  arrival_date?: string | null;
  inspection_status?: string | null;
  accepted?: boolean | null;
  status?: string | null;
  deal?: Deal;
}

export interface Payment {
  id: number;
  deal_id_local_id: number;
  payment_type?: string | null;
  amount?: Numeric;
  paid_in?: string | null;
  paid_at?: string | null;
}

export interface Deal {
  id: number;
  offer_id: number;
  agreed_price_per_kg?: Numeric;
  agree_price_per_kg?: Numeric;
  delivery_date?: string | null;
  status?: string | null;
  offer?: Offer;
  adjustments?: Adjustment[];
  deal_inspections?: DealInspection[];
  payments?: Payment[];
}

export interface ChatMessage {
  id: number;
  from_id: number;
  to_id: number;
  messages: string;
  time_stamp?: string | null;
  seen?: boolean;
  status?: string | null;
  sender?: User;
  receiver?: User;
}

export interface DeliveryDetails {
  enabled: boolean;
  pickupLocation: string;
  dropoffLocation: string;
  pickupLat: string;
  pickupLng: string;
  dropoffLat: string;
  dropoffLng: string;
  transportCost: string;
  notes: string;
  updatedAt: string;
}

export interface RankedOffer {
  offer: Offer;
  quantity: number;
  grossPayout: number;
  allocatedPuhunan: number;
  transportCost: number;
  trueNetProfit: number;
  margin: number;
  breakEvenPrice: number;
  priceGap: number;
  belowBreakEven: boolean;
  rank: number;
}
