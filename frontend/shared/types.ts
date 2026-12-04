export type Role = "admin" | "assistant" | "farmer" | "manager" | "buyer" | "business_owner";

export type PublicSignupRole = Extract<Role, "buyer" | "farmer" | "business_owner">;
export type OnboardingRole = Extract<Role, "buyer" | "farmer" | "business_owner" | "manager">;

export type VerificationChannel = "email" | "phone";

export type VerificationFlow = "login_2fa" | "register" | "otp_login" | "social_login";
export type SellerStatus = "not_applied" | "pending" | "approved" | "rejected" | "revoked";
export type TrustBadge = "id_verified" | "business_verified";
export type DocumentCategory = "valid_id" | "backup_proof" | "business_paper" | "alternative_proof";

export type Numeric = number | string | null | undefined;

/** Legacy-compatible company profile fields returned from a user's company relation. */
export interface BusinessProfileFields {
  company_name?: string | null;
  farm_name?: string | null;
  business_type?: string | null;
  registration_number?: string | null;
  tin?: string | null;
  tin_dti_number?: string | null;
  street?: string | null;
  barangay?: string | null;
  city_municipality?: string | null;
  province?: string | null;
  region?: string | null;
  postal_code?: string | null;
}

export interface PersonalAddressFields {
  personal_street?: string | null;
  personal_barangay?: string | null;
  personal_city_municipality?: string | null;
  personal_province?: string | null;
  personal_region?: string | null;
  personal_postal_code?: string | null;
}

export interface User extends BusinessProfileFields, PersonalAddressFields {
  managed_branch_id?: number | null;
  managed_branch_name?: string | null;
  managed_branch_can_sell?: boolean;
  id: number;
  company_id?: number | null;
  company?: FarmBusiness | null;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  birthdate?: string | null;
  email: string;
  phone?: string | null;
  role: Role;
  primary_role?: Role;
  active_role?: Role;
  assigned_roles?: Role[];
  available_roles?: Role[];
  can_sell?: boolean;
  seller_status?: SellerStatus;
  seller_rejection_reason?: string | null;
  verification?: string | null;
  verification_status?: string | null;
  verification_reason?: string | null;
  trust_badge?: TrustBadge | null;
  invited_branch_id?: number | null;
  upgraded_to_business_at?: string | null;
  contact_verified?: boolean;
  onboarding_complete?: boolean;
  email_verified_at?: string | null;
  phone_verified_at?: string | null;
  created_at?: string | null;
  full_name?: string;
  documents?: DocumentRecord[];
  ownedBranches?: Branch[];
  managedBranches?: Branch[];
}

export interface FarmPlanting {
  id: number;
  branch_id?: number | null;
  business_id?: number | null;
  crop_id?: number | null;
  cycle_id?: number | null;
  batch_label?: string | null;
  planting_date?: string | null;
  initial_planted_count?: number | null;
  current_alive_count?: number | null;
  bearing_count?: number | null;
  area_hectares?: Numeric;
  management_level?: string | null;
  status?: string | null;
  crop?: Crop | null;
  branch?: Pick<Branch, "id" | "name" | "address" | "manager_id"> | null;
  cycle?: Cycle | null;
}

export interface FarmBusiness {
  id: number;
  owner_user_id: number | null;
  business_name: string;
  business_type?: string | null;
  tin_dti_number?: string | null;
  street?: string | null;
  barangay?: string | null;
  referral_code?: string | null;
  municipality?: string | null;
  province?: string | null;
  region?: string | null;
  postal_code?: string | null;
  latitude?: Numeric;
  longitude?: Numeric;
  created_at?: string | null;
  updated_at?: string | null;
  branches_count?: number;
  workers_count?: number;
  managers_count?: number;
  plantings_count?: number;
  owner?: User;
  branches?: Branch[];
  workers?: Worker[];
  managers?: RoleAssignment[];
  plantings?: FarmPlanting[];
}

/** One branch belongs to a business owner and has at most one manager. */
export interface Branch {
  manager_can_sell?: boolean;
  id: number;
  farm_business_id?: number | null;
  owner_id: number;
  manager_id?: number | null;
  name: string;
  address?: string | null;
  status?: string | null;
  invitation_code?: string | null;
  invitation_expires_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  owner?: User;
  manager?: User | null;
  farm_business?: FarmBusiness | null;
  plantings?: FarmPlanting[];
}

export interface StatusChangeLog {
  id: number;
  entity_type: "branch" | "cycle";
  entity_id: number;
  old_status?: string | null;
  new_status: string;
  changed_by: number;
  note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  changed_by_user?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email">;
  changedBy?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email">;
}

export interface RoleRecord {
  id: number;
  name: string;
}

export interface RoleAssignment {
  id: number;
  user_id: number;
  role_id: number;
  status: "pending" | "approved" | "rejected";
  business_id?: number | null;
  referral_code_used?: string | null;
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  role?: RoleRecord;
  business?: Pick<FarmBusiness, "id" | "business_name" | "referral_code"> | null;
  user?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email" | "phone" | "role">;
}

export interface SellerApplication {
  user_id: number;
  user: Pick<User, "first_name" | "middle_name" | "last_name" | "email">;
  status: Exclude<SellerStatus, "not_applied">;
  document_type?: string | null;
  has_document: boolean;
  reason?: string | null;
}

export interface DocumentRecord {
  id: number;
  user_id: number;
  document_type: string;
  document_category?: DocumentCategory | null;
  notes?: string | null;
  original_name?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  has_file?: boolean;
  status?: string | null;
  verified_at?: string | null;
  uploaded_at?: string | null;
  has_image?: boolean;
  user?: User;
}

export type HarvestModel = "periodic_harvest" | "continuous_harvest" | "one_time";

export type CropType =
  | "fruit"
  | "vegetable"
  | "root_crop"
  | "grain"
  | "legume"
  | "herb_spice"
  | "plantation"
  | "other";

export interface CropCategory {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  crops?: Crop[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CropVariety {
  id: number;
  created_by?: number | null;
  name: string;
  type?: string | null;
  code?: string | null;
  description?: string | null;
  crops_count?: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface YieldCalculationModel {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  required_inputs?: string[] | null;
  formula_config?: Record<string, unknown> | null;
  crops_count?: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface YieldForecastSettings {
  enabled: boolean;
  minimum_trend_records: number;
}

export interface YieldReferenceSummaryRange {
  unit: string;
  min_yield: number;
  max_yield: number;
  avg_yield: number;
  reference_count: number;
}

export interface YieldReferenceSummary {
  per_plant?: YieldReferenceSummaryRange;
  per_plant_year?: YieldReferenceSummaryRange;
  per_plant_cycle?: YieldReferenceSummaryRange;
  per_hectare?: YieldReferenceSummaryRange;
}

export interface CropAgronomyProfile {
  id?: number;
  crop_id?: number;
  crop_variety_id?: number | null;
  yield_reference_summary?: YieldReferenceSummary | null;
  days_to_maturity?: number | null;
  years_to_first_bearing?: number | string | null;
  productive_lifespan_years?: number | null;
  row_spacing_m?: number | string | null;
  plant_spacing_m?: number | string | null;
  plants_per_hectare?: number | null;
  min_yield_kg_per_plant_year?: number | string | null;
  max_yield_kg_per_plant_year?: number | string | null;
  min_yield_kg_per_ha?: number | string | null;
  max_yield_kg_per_ha?: number | string | null;
  min_temp_c?: number | string | null;
  max_temp_c?: number | string | null;
  min_rainfall_mm?: number | null;
  max_rainfall_mm?: number | null;
  min_altitude_m?: number | null;
  max_altitude_m?: number | null;
  soil_ph_min?: number | string | null;
  soil_ph_max?: number | string | null;
  soil_types?: string[] | null;
  sunlight?: string | null;
  water_requirement?: string | null;
  planting_months?: number[] | null;
  harvest_months?: number[] | null;
  propagation_methods?: string[] | null;
  notes?: string | null;
}

/** Generic catalogue entry: any harvestable produce that can be listed for bidding. */
export interface Crop {
  id: number;
  crop_name?: string | null;
  crop_category_id?: number | null;
  crop_variety_id?: number | null;
  calculation_model_id?: number | null;
  /** Convenience field returned by the API from the category relation. */
  category_name?: string | null;
  category?: CropCategory | null;
  variety?: CropVariety | null;
  scientific_name?: string | null;
  local_name?: string | null;
  family?: string | null;
  growth_habit?: string | null;
  life_cycle?: string | null;
  description?: string | null;
  image_path?: string | null;
  is_active?: boolean | null;
  crop_type?: CropType | string | null;
  harvest_model?: HarvestModel | string | null;
  agronomy_profile?: CropAgronomyProfile | null;
  agronomyProfile?: CropAgronomyProfile | null;
  created_at?: string | null;
  updated_at?: string | null;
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

/** A crop attached to a cycle through the cycle_crop pivot. */
export interface CycleCropEntry extends Crop {
  pivot?: {
    cycle_id: number;
    crop_id: number;
    quantity?: Numeric | null;
    created_at?: string | null;
    updated_at?: string | null;
  };
}

export interface ProductionStage {
  stage: string;
  start_date: string;
  estimated_duration_days: number;
  expected_end_date: string;
  actual_end_date: string | null;
  actual_duration_days: number | null;
  schedule_variance_days: number | null;
  status: "in_progress" | "overdue" | "completed";
}

export interface Cycle {
  branch_id?: number | null;
  id: number;
  farm_planting_id?: number | null;
  crop_id: number;
  farmer_id: number;
  tree_count?: Numeric;
  total_puhunan?: Numeric;
  status?: string | null;
  target_profit?: Numeric;
  length_days?: number | null;
  starting_date?: string | null;
  end_date?: string | null;
  stage?: string | null;
  date_from?: string | null;
  date_to?: string | null;
  duration_days?: number | null;
  farm_planting?: {
    id: number;
    branch_id?: number | null;
    business_id?: number | null;
    batch_label?: string | null;
  } | null;
  crop?: Crop;
  /** Crops attached through the cycle_crop pivot, each with its own quantity. */
  crops?: CycleCropEntry[];
  farmer?: User;
  calculator?: CycleCalculator | null;
  expenses?: Expense[];
  results?: ResultRecord[];
  stocks?: Stock[];
  production_stages?: ProductionStage[];
  metrics?: CycleMetric[];
  profit_shares?: CycleProfitShare[];
}

export interface Worker {
  id: number;
  business_id?: number | null;
  name: string;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  role_title?: string | null;
  salary?: Numeric;
  status?: string | null;
  expenses_count?: number;
  expenses?: Expense[];
}

export interface Expense {
  id: number;
  cycle_id: number;
  supplier_name?: string | null;
  date?: string | null;
  notes?: string | null;
  stage?: string | null;
  category?: string | null;
  worker_id?: number | null;
  amount: Numeric;
  expense_date?: string | null;
  input_date?: string | null;
  cycle?: Cycle;
  worker?: Worker | null;
  items?: ExpenseItem[];
}

export interface ExpenseItem {
  id: number;
  expense_id: number;
  worker_id?: number | null;
  expense_date?: string | null;
  category?: string | null;
  description?: string | null;
  qty: Numeric;
  unit_price: Numeric;
  total_amount: Numeric;
  worker?: Worker | null;
  expense?: Expense;
}

export interface CycleMetric {
  id: number;
  cycle_id: number;
  cost_per_tree?: Numeric;
  yield_per_tree_kg?: Numeric;
  cost_per_kg?: Numeric;
  break_even_price_per_kg?: Numeric;
  average_selling_price_per_kg?: Numeric;
  net_income?: Numeric;
  net_income_per_tree?: Numeric;
  profit_margin_percentage?: Numeric;
  created_at?: string | null;
  cycle?: Cycle;
}

export interface CycleProfitShare {
  id: number;
  cycle_id: number;
  stakeholder_role: string;
  share_count?: number | null;
  percentage: Numeric;
  description?: string | null;
  created_at?: string | null;
  cycle?: Cycle;
}

export interface CycleProfitShareEdit {
  id: number;
  cycle_profit_share_id?: number | null;
  cycle_id?: number | null;
  edited_by?: number | null;
  old_values: Record<string, string | number | boolean | null>;
  new_values: Record<string, string | number | boolean | null>;
  created_at?: string | null;
  editor?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email"> | null;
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
  cycle_id?: number | null;
  quantity_harvested_kg?: Numeric;
  quantity_remaining_kg?: Numeric;
  quality_grade?: string | null;
  cycle?: Cycle;
  listings?: Listing[];
  local_buys?: LocalBuy[];
}

export interface ListingStockComponent {
  id: number;
  listing_id: number;
  stock_id: number;
  quantity_kg: Numeric;
  puhunan_per_kg?: Numeric;
  stock?: Stock;
}

export interface Listing {
  forecast_cycle_id?: number | null;
  forecast_cycle?: Cycle | null;
  expected_harvest_on?: string | null;
  has_crop_photo?: boolean;
  can_manage_listing?: boolean;
  id: number;
  stock_id: number | null;
  yield_log_id?: number | null;
  quantity_kg?: Numeric;
  asking_price_per_kg?: Numeric;
  minimum_bid_per_kg?: Numeric;
  is_transportation_avail?: boolean | null;
  status?: string | null;
  bidding_closed?: boolean;
  stock?: Stock;
  yield_log?: {
    id: number;
    planting_id?: number | null;
    cycle_id?: number | null;
    planting?: {
      id: number;
      branch_id?: number | null;
      business_id?: number | null;
    } | null;
    cycle?: Cycle | null;
  } | null;
  components?: ListingStockComponent[];
  offers?: Offer[];
}

export interface OfferMatchmaker {
  profit_basis: "estimated_pre_award";
  requested_quantity_kg: number;
  quantity_specified: boolean;
  listing_quantity_kg: number;
  remaining_to_release_kg: number;
  offered_price_per_kg: number;
  gross_offer_value: number;
  allocated_production_cost: number;
  applicable_discount_amount: number;
  seller_paid_transport: number;
  other_selling_expenses: number;
  estimated_true_net_profit: number;
  estimated_profit_margin_pct: number;
  break_even_price_per_kg: number;
  effective_net_price_per_kg: number;
  price_gap_over_break_even: number;
  below_break_even: boolean;
  below_confirmed_minimum: boolean;
  is_eligible_for_award: boolean;
  buyer_approved_discounts: string[];
  is_recommended: boolean;
  rank: number | null;
}

export interface Offer {
  id: number;
  buyer_id: number;
  listing_id: number;
  offered_price_per_kg?: Numeric;
  requested_quantity_kg?: Numeric | null;
  estimated_transport_cost?: Numeric | null;
  applicable_discount_amount?: Numeric | null;
  other_selling_expenses?: Numeric | null;
  matchmaker?: OfferMatchmaker | null;
  valid_until?: string | null;
  status?: string | null;
  verification?: string | null;
  buyer?: User;
  listing?: Listing;
  deals?: Deal[];
}

export interface AdminMarketplaceEdit {
  id: number;
  target_type: "listing" | "offer" | "deal";
  target_id: number;
  action: string;
  old_values: Record<string, string | number | boolean | null>;
  new_values: Record<string, string | number | boolean | null>;
  reason: string;
  edited_by?: number | null;
  editor_name: string;
  created_at?: string | null;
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
  reason?: string | null;
  /** Damaged (sira) kilograms found at inspection. */
  damaged_kg?: Numeric;
  /** Missing (kulang) kilograms found at inspection. */
  missing_kg?: Numeric;
  deduction_reason?: string | null;
  deal?: Deal;
}

/** One vehicle/trip carrying part of a deal's ordered quantity. */
export interface DealDelivery {
  id: number;
  deal_id: number;
  trip_number: number;
  quantity_kg: Numeric;
  vehicle?: string | null;
  driver?: string | null;
  departure_date?: string | null;
  arrival_date?: string | null;
  status?: string | null;
  inspection_status?: string | null;
  accepted?: boolean | null;
  reason?: string | null;
  notes?: string | null;
  /** Sira (damaged) and kulang (missing) kilograms recorded at inspection. */
  damaged_kg?: Numeric;
  missing_kg?: Numeric;
  deduction_reason?: string | null;
  /** Trip scheduled to cover the shortfall of an earlier trip. */
  replaces_delivery_id?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  deal?: Deal;
}

/** A scheduled slice of a deal's unpaid balance ("utang"). */
export interface DealInstallment {
  id: number;
  deal_id: number;
  installment_number: number;
  label?: string | null;
  amount: Numeric;
  paid_amount?: Numeric;
  due_date?: string | null;
  status?: string | null;
  paid_at?: string | null;
  payment_id?: number | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  deal?: Deal;
  payment?: Payment | null;
}

export interface Payment {
  id: number;
  deal_id_local_id: number;
  payment_type?: string | null;
  amount?: Numeric;
  paid_in?: string | null;
  paid_at?: string | null;
  /** Null for legacy recorded payments; PayRex uses pending/succeeded/expired/failed. */
  payment_status?: string | null;
  currency?: string | null;
  payrex_checkout_id?: string | null;
  payrex_payment_intent_id?: string | null;
  payrex_payment_id?: string | null;
  payrex_status?: string | null;
  failure_reason?: string | null;
  /** Receipt/photo uploaded for an offline payment. */
  proof_path?: string | null;
  proof_name?: string | null;
  proof_mime?: string | null;
  proof_uploaded_at?: string | null;
  /** Public URL generated by the API from `proof_path`. */
  proof_url?: string | null;
}

export interface Refund {
  id: number;
  deal_id: number;
  amount?: Numeric;
  status?: string | null;
  reason?: string | null;
  requested_at?: string | null;
  refunded_at?: string | null;
  refund_note?: string | null;
  payrex_refund_id?: string | null;
  payrex_status?: string | null;
  deal?: Deal;
}

export interface PayrexCheckoutResponse {
  url: string;
  checkout_id: string;
  payment_id: number;
}

export interface Deal {
  can_manage_fulfillment?: boolean;
  id: number;
  offer_id: number;
  awarded_quantity_kg?: Numeric | null;
  released_quantity_kg?: Numeric | null;
  estimated_net_profit?: Numeric | null;
  agreed_price_per_kg?: Numeric;
  agree_price_per_kg?: Numeric;
  delivery_date?: string | null;
  /** Seller-set deadline for the remaining balance. */
  due_date?: string | null;
  /** Computed by the API when a balance is still open past a deadline. */
  is_overdue?: boolean;
  /** Derived from delivered kg minus sira/kulang deductions. */
  billable_kg?: Numeric;
  deducted_kg?: Numeric;
  /** Agreed price x billable kg; the bill always follows inspection deductions. */
  bill_total?: Numeric;
  /** One or more agreed payment scenarios, stored one per line. */
  payment_terms?: string | null;
  /** Day used to generate monthly interest entries for installment terms. */
  installment_start_date?: string | null;
  /** Persisted installment plan inputs. */
  installment_months?: number | null;
  interest_rate?: Numeric | null;
  /** Collect the balance when delivery is accepted; deadlines start at that point. */
  collect_on_delivery?: boolean | null;
  status?: string | null;
  cancellation_reason?: string | null;
  /** Set when the buyer refused the whole lot at inspection. */
  return_reason?: string | null;
  offer?: Offer;
  adjustments?: Adjustment[];
  /** Laravel serializes the Eloquent relation as `dealInspections`. */
  dealInspections?: DealInspection[];
  /** Kept for older API responses that used snake_case. */
  deal_inspections?: DealInspection[];
  /** Split/partial delivery trips for this deal. */
  deliveries?: DealDelivery[];
  /** Scheduled balance/installments for this deal. */
  installments?: DealInstallment[];
  payments?: Payment[];
  refund?: Refund | null;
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

export type DeliveryRouteMode = "drive" | "light_truck" | "truck";

/** How the driver's delivery fee is quoted in the voucher. */
export type DeliveryFeeType = "per_kg" | "flat";

export interface DeliveryPoint {
  lat: number;
  lng: number;
}

/** A Geoapify autocomplete result selected in the delivery voucher. */
export interface GeoapifyPlace {
  id: string;
  label: string;
  detail?: string;
  lat: number;
  lng: number;
}

/** Road distance returned by Geoapify for a delivery voucher. */
export interface DeliveryRouteResult {
  provider: "geoapify";
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  mode: DeliveryRouteMode;
  calculatedAt: string;
  /** Simplified road geometry used to draw the voucher map. */
  geometry?: DeliveryPoint[];
}

export interface DeliveryDetails {
  enabled: boolean;
  pickupLocation: string;
  dropoffLocation: string;
  pickupLat: string;
  pickupLng: string;
  dropoffLat: string;
  dropoffLng: string;
  /** Kilograms assigned to this delivery voucher. */
  deliveryKg: string;
  feeType: DeliveryFeeType;
  /** Used when `feeType` is `per_kg`. */
  perKgFee: string;
  /** Used when `feeType` is `flat`. */
  flatFee: string;
  /** Fuel/gas cost added on top of the delivery fee. */
  gasFee: string;
  /** Derived total saved on the deal as the transport adjustment. */
  transportCost: string;
  notes: string;
  updatedAt: string;
  route?: DeliveryRouteResult | null;
}

export interface RankedOffer {
  offer: Offer;
  quantity: number;
  grossPayout: number;
  allocatedPuhunan: number;
  discountAmount: number;
  transportCost: number;
  otherSellingExpenses: number;
  trueNetProfit: number;
  margin: number;
  breakEvenPrice: number;
  priceGap: number;
  belowBreakEven: boolean;
  belowConfirmedMinimum: boolean;
  isEligible: boolean;
  isRecommended: boolean;
  remainingToReleaseKg: number;
  profitBasis: "estimated_pre_award";
  buyerApprovedDiscounts: string[];
  rank: number;
}

export interface DiscountVerification {
  id: number;
  user_id: number;
  discount_type: string;
  status: "pending" | "approved" | "rejected" | string;
  reference_number?: string | null;
  document_path?: string | null;
  notes?: string | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  user?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email">;
  reviewer?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email"> | null;
}

export interface AppNotification {
  id: number;
  user_id?: number | null;
  type: string;
  title: string;
  body?: string | null;
  data?: Record<string, unknown> | null;
  read_at?: string | null;
  created_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  creator?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email"> | null;
}

export interface ProductionTemplate {
  id: number;
  crop_id?: number | null;
  crop_category_id?: number | null;
  name: string;
  description?: string | null;
  stages?: Array<Record<string, unknown>> | null;
  estimated_duration_days?: number | null;
  is_active?: boolean;
  created_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  crop?: Pick<Crop, "id" | "crop_name" | "local_name" | "scientific_name" | "variety"> | null;
  category?: Pick<CropCategory, "id" | "name"> | null;
  creator?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email"> | null;
}

export interface HarvestYieldReference {
  id: number;
  crop_id?: number | null;
  crop_variety_id?: number | null;
  crop_name: string;
  variety_name?: string | null;
  region?: string | null;
  season?: string | null;
  min_yield?: Numeric;
  max_yield?: Numeric;
  avg_yield?: Numeric;
  yield_unit?: string | null;
  source?: string | null;
  is_validated?: boolean;
  validated_by?: number | null;
  validated_at?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  crop?: Pick<Crop, "id" | "crop_name"> | null;
  variety?: Pick<CropVariety, "id" | "name"> | null;
  validator?: Pick<User, "id" | "first_name" | "middle_name" | "last_name" | "email"> | null;
}