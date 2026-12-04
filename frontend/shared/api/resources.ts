import { api } from "@/shared/api/client";
import type {
  Adjustment,
  AdminMarketplaceEdit,
  Branch,
  BusinessProfileFields,
  ChatMessage,
  Crop, CropAgronomyProfile,
  CropCategory,
  CropType,
  Cycle,
  CycleCalculator,
  CycleMetric,
  CycleProfitShare,
  CycleProfitShareEdit,
  Deal,
  DealDelivery,
  DealInstallment,
  DealInspection,
  DocumentRecord,
  Expense,
  ExpenseItem,
  CropVariety,
  FarmBusiness,
  HarvestModel,
  Listing,
  LocalBuy,
  Offer,
  PersonalAddressFields,
  PayrexCheckoutResponse,
  Payment,
  ProductionStage,
  Refund,
  ResultRecord,
  Role,
  StatusChangeLog,
  Stock,
  User,
  Worker,
  DiscountVerification,
  AppNotification,
  ProductionTemplate,
  HarvestYieldReference,
  YieldForecastSettings,
  YieldCalculationModel,
  DocumentCategory,
} from "@/shared/types";

type Params = Record<string, string | number | boolean | undefined>;

async function getList<T>(path: string, params?: Params): Promise<T[]> {
  const { data } = await api.get<T[]>(path, { params });
  return data;
}

async function getOne<T>(path: string): Promise<T> {
  const { data } = await api.get<T>(path);
  return data;
}

async function postOne<T>(path: string, payload: unknown): Promise<T> {
  const { data } = await api.post<T>(path, payload);
  return data;
}

async function putOne<T>(path: string, payload: unknown): Promise<T> {
  const { data } = await api.put<T>(path, payload);
  return data;
}

/** Clear the JSON default so the browser sets the multipart boundary. */
async function postForm<T>(path: string, form: FormData): Promise<T> {
  const { data } = await api.post<T>(path, form, {
    headers: { "Content-Type": undefined },
  });
  return data;
}

async function patchOne<T>(path: string, payload: unknown): Promise<T> {
  const { data } = await api.patch<T>(path, payload);
  return data;
}

async function remove(path: string): Promise<void> {
  await api.delete(path);
}

/* -------------------------------------------------------------------------- */
/* Users & documents                                                          */
/* -------------------------------------------------------------------------- */

export function listUsers(params?: Params): Promise<User[]> {
  return getList<User>("/api/users", params);
}

export function getUser(id: number): Promise<User> {
  return getOne<User>(`/api/users/${id}`);
}

export function updateUser(id: number, payload: Partial<User> & { password?: string }): Promise<User> {
  return patchOne<User>(`/api/users/${id}`, payload);
}

export function createUser(payload: BusinessProfileFields & PersonalAddressFields & {
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  birthdate?: string | null;
  email: string;
  password: string;
  role: Role;
  verification?: string | null;
  company_id?: number | null;
}): Promise<User> {
  return postOne<User>("/api/users", payload);
}

export function deleteUser(id: number): Promise<void> {
  return remove(`/api/users/${id}`);
}

export function listDocuments(params?: Params): Promise<DocumentRecord[]> {
  return getList<DocumentRecord>("/api/documents", params);
}

export async function createDocument(payload: {
  user_id: number;
  challenge_token?: string;
  document_type: string;
  document_category?: DocumentCategory;
  notes?: string;
  file?: File | null;
  status?: string;
  verified_at?: string | null;
  image?: File;
}): Promise<DocumentRecord> {
  const form = new FormData();
  form.append("user_id", String(payload.user_id));
  form.append("document_type", payload.document_type);
  if (payload.document_category) form.append("document_category", payload.document_category);
  if (payload.notes?.trim()) form.append("notes", payload.notes.trim());
  if (payload.challenge_token) form.append("challenge_token", payload.challenge_token);
  if (payload.status) form.append("status", payload.status);
  if (payload.verified_at) form.append("verified_at", payload.verified_at);
  if (payload.file) form.append("file", payload.file, payload.file.name);
  if (payload.image) form.append("image", payload.image, payload.image.name);
  return postForm<DocumentRecord>("/api/documents", form);
}

export async function getDocumentImage(id: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/api/documents/${id}/image`, {
    responseType: "blob",
  });
  return data;
}

export async function deleteDocument(documentId: number): Promise<void> {
  await api.delete(`/api/documents/${documentId}`);
}

export function updateDocument(
  id: number,
  payload: Partial<DocumentRecord>,
): Promise<DocumentRecord> {
  return patchOne<DocumentRecord>(`/api/documents/${id}`, payload);
}

/* -------------------------------------------------------------------------- */
/* Branches                                                                   */
/* -------------------------------------------------------------------------- */

export function listBranches(params?: Params): Promise<Branch[]> {
  return getList<Branch>("/api/branches", params);
}

export function getBranch(id: number): Promise<Branch> {
  return getOne<Branch>(`/api/branches/${id}`);
}

/** Manager/seller accounts the signed-in business owner has created. */
export type BranchManager = User & { branches_count?: number };

export function listBranchManagers(): Promise<BranchManager[]> {
  return getList<BranchManager>("/api/branches/managers");
}

export function createBranchManager(payload: {
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  email: string;
  phone?: string | null;
  password: string;
}): Promise<BranchManager> {
  return postOne<BranchManager>("/api/branches/managers", payload);
}

export function createBranch(payload: {
  farm_business_id?: number;
  name: string;
  address?: string | null;
  manager_id?: number | null;
  owner_id?: number;
}): Promise<Branch> {
  return postOne<Branch>("/api/branches", payload);
}

export function updateBranch(
  id: number,
  payload: Partial<Branch>,
): Promise<Branch> {
  return patchOne<Branch>(`/api/branches/${id}`, payload);
}

export function deleteBranch(id: number): Promise<void> {
  return remove(`/api/branches/${id}`);
}

export function updateBranchStatus(
  id: number,
  payload: { status: string; note?: string | null },
): Promise<Branch> {
  return patchOne<Branch>(`/api/branches/${id}/status`, payload);
}

export function listBranchStatusLogs(id: number): Promise<StatusChangeLog[]> {
  return getList<StatusChangeLog>(`/api/branches/${id}/status-logs`);
}

/* -------------------------------------------------------------------------- */
/* Crops, cycles and calculators                                              */
/* -------------------------------------------------------------------------- */

export interface CropInput {
  crop_name?: string | null;
  crop_category_id?: number | null;
  crop_variety_id?: number | null;
  calculation_model_id?: number | null;
  scientific_name?: string | null;
  local_name?: string | null;
  family?: string | null;
  growth_habit?: string | null;
  life_cycle?: string | null;
  description?: string | null;
  image_path?: string | null;
  is_active?: boolean | null;
  crop_type?: CropType;
  harvest_model?: HarvestModel;
  agronomy_profile?: Partial<CropAgronomyProfile> | null;
}

export function listCrops(params?: Params): Promise<Crop[]> {
  return getList<Crop>("/api/crops", params);
}

export function createCrop(payload: CropInput): Promise<Crop> {
  return postOne<Crop>("/api/crops", payload);
}

export function updateCrop(id: number, payload: Partial<CropInput>): Promise<Crop> {
  return patchOne<Crop>(`/api/crops/${id}`, payload);
}

export function deleteCrop(id: number): Promise<void> {
  return remove(`/api/crops/${id}`);
}

export function listCropCategories(params?: Params): Promise<CropCategory[]> {
  return getList<CropCategory>("/api/crop-categories", params);
}

export function createCropCategory(payload: {
  name: string;
  slug?: string;
  description?: string | null;
}): Promise<CropCategory> {
  return postOne<CropCategory>("/api/crop-categories", payload);
}

export function updateCropCategory(id: number, payload: { name?: string; slug?: string; description?: string | null }): Promise<CropCategory> {
  return patchOne<CropCategory>(`/api/crop-categories/${id}`, payload);
}

export function deleteCropCategory(id: number): Promise<void> {
  return remove(`/api/crop-categories/${id}`);
}

export function listCropVarieties(params?: Params): Promise<CropVariety[]> {
  return getList<CropVariety>("/api/crop-varieties", params);
}

export function createCropVariety(payload: { name: string; type?: string | null; code?: string | null; description?: string | null }): Promise<CropVariety> {
  return postOne<CropVariety>("/api/crop-varieties", payload);
}

export function updateCropVariety(id: number, payload: { name?: string; type?: string | null; code?: string | null; description?: string | null }): Promise<CropVariety> {
  return patchOne<CropVariety>(`/api/crop-varieties/${id}`, payload);
}

export function deleteCropVariety(id: number): Promise<void> {
  return remove(`/api/crop-varieties/${id}`);
}

export function listYieldCalculationModels(params?: Params): Promise<YieldCalculationModel[]> {
  return getList<YieldCalculationModel>("/api/yield-calculation-models", params);
}

export function importYieldCalculationModelArtifact(
  file: File,
): Promise<{ created: number; updated: number; total: number }> {
  const form = new FormData();
  form.append("file", file, file.name);
  return postForm("/api/yield-calculation-models/import", form);
}

export function createYieldCalculationModel(payload: {
  code: string;
  name: string;
  description?: string | null;
  required_inputs?: string[] | null;
  formula_config?: Record<string, unknown> | null;
}): Promise<YieldCalculationModel> {
  return postOne<YieldCalculationModel>("/api/yield-calculation-models", payload);
}

export function updateYieldCalculationModel(id: number, payload: {
  code?: string;
  name?: string;
  description?: string | null;
  required_inputs?: string[] | null;
  formula_config?: Record<string, unknown> | null;
}): Promise<YieldCalculationModel> {
  return patchOne<YieldCalculationModel>(`/api/yield-calculation-models/${id}`, payload);
}

export function deleteYieldCalculationModel(id: number): Promise<void> {
  return remove(`/api/yield-calculation-models/${id}`);
}

export function listCycles(params?: Params): Promise<Cycle[]> {
  return getList<Cycle>("/api/cycles", params);
}

export function getCycle(id: number): Promise<Cycle> {
  return getOne<Cycle>(`/api/cycles/${id}`);
}

export function createCycle(payload: {
  branch_id?: number;
  crop_id: number;
  farmer_id: number;
  /** Legacy single-crop count; use `crops` for per-crop quantities. */
  tree_count?: number | null;
  crops?: Array<{ crop_id: number; quantity?: number | null }>;
  total_puhunan?: number | null;
  status?: string;
  target_profit?: number | null;
  length_days?: number | null;
  starting_date?: string | null;
  end_date?: string | null;
  stage?: string;
  date_from?: string | null;
  date_to?: string | null;
}): Promise<Cycle> {
  return postOne<Cycle>("/api/cycles", payload);
}

export function updateCycle(
  id: number,
  payload: Partial<Omit<Cycle, "crops">> & {
    crops?: Array<{ crop_id: number; quantity?: number | null }>;
  },
): Promise<Cycle> {
  return patchOne<Cycle>(`/api/cycles/${id}`, payload);
}

export type StageChange =
  | { action: "start" | "schedule"; start_date: string; estimated_duration_days: number }
  | { action: "complete"; actual_end_date: string }
  | { action: "correct"; start_date: string; estimated_duration_days: number; actual_end_date: string };

export function updateProductionStage(cycleId: number, stage: string, change: StageChange): Promise<ProductionStage> {
  return postOne<ProductionStage>(`/api/cycles/${cycleId}/production-stages/${stage}`, change);
}

export function deleteCycle(id: number): Promise<void> {
  return remove(`/api/cycles/${id}`);
}

export function updateCycleStatus(
  id: number,
  payload: { status: string; note?: string | null },
): Promise<Cycle> {
  return patchOne<Cycle>(`/api/cycles/${id}/status`, payload);
}

export function listCycleStatusLogs(id: number): Promise<StatusChangeLog[]> {
  return getList<StatusChangeLog>(`/api/cycles/${id}/status-logs`);
}

export function listStatusChangeLogs(params?: Params): Promise<StatusChangeLog[]> {
  return getList<StatusChangeLog>("/api/status-change-logs", params);
}

export function createCalculator(payload: {
  cycle_id: number;
  desired_profit: number;
  expected_yield_kg?: number | null;
  target_selling_price_per_kg?: number | null;
  projected_roi_percentage?: number | null;
}): Promise<CycleCalculator> {
  return postOne<CycleCalculator>("/api/cycle-calculators", payload);
}

export function updateCalculator(
  id: number,
  payload: Partial<CycleCalculator>,
): Promise<CycleCalculator> {
  return patchOne<CycleCalculator>(`/api/cycle-calculators/${id}`, payload);
}

/* -------------------------------------------------------------------------- */
/* Workers and expenses                                                       */
/* -------------------------------------------------------------------------- */

export function listWorkers(params?: Params): Promise<Worker[]> {
  return getList<Worker>("/api/workers", params);
}

type WorkerNameInput = { first_name: string; middle_name?: string | null; last_name: string } | { name: string };

export function createWorker(payload: WorkerNameInput & { salary?: number | null; branch_id?: number }): Promise<Worker> {
  return postOne<Worker>("/api/workers", payload);
}

export function updateWorker(id: number, payload: Partial<Worker> & { branch_id?: number }): Promise<Worker> {
  return patchOne<Worker>(`/api/workers/${id}`, payload);
}

export function deleteWorker(id: number, branchId?: number): Promise<void> {
  return remove("/api/workers/" + id + (branchId ? "?branch_id=" + branchId : ""));
}

export function listExpenses(params?: Params): Promise<Expense[]> {
  return getList<Expense>("/api/expenses", params);
}

export interface ExpenseItemPayload {
  worker_id?: number | null;
  expense_date?: string | null;
  category?: string;
  description?: string | null;
  qty: number;
  unit_price: number;
  total_amount?: number;
}

export function createExpense(payload: {
  cycle_id: number;
  supplier_name?: string | null;
  date?: string | null;
  notes?: string | null;
  stage?: string | null;
  category?: string;
  worker_id?: number | null;
  amount?: number;
  expense_date?: string | null;
  input_date?: string | null;
  items?: ExpenseItemPayload[];
}): Promise<Expense> {
  return postOne<Expense>("/api/expenses", payload);
}

export function updateExpense(id: number, payload: Partial<Expense>): Promise<Expense> {
  return patchOne<Expense>(`/api/expenses/${id}`, payload);
}

export function deleteExpense(id: number): Promise<void> {
  return remove(`/api/expenses/${id}`);
}

export function listExpenseItems(params?: Params): Promise<ExpenseItem[]> {
  return getList<ExpenseItem>("/api/expense-items", params);
}

export function createExpenseItem(payload: {
  expense_id: number;
  worker_id?: number | null;
  expense_date?: string | null;
  category?: string;
  description?: string;
  qty?: number;
  unit_price?: number;
  total_amount?: number;
}): Promise<ExpenseItem> {
  return postOne<ExpenseItem>("/api/expense-items", payload);
}

export function updateExpenseItem(
  id: number,
  payload: Partial<ExpenseItem>,
): Promise<ExpenseItem> {
  return patchOne<ExpenseItem>(`/api/expense-items/${id}`, payload);
}

export function deleteExpenseItem(id: number): Promise<void> {
  return remove(`/api/expense-items/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Cycle metrics and profit sharing                                           */
/* -------------------------------------------------------------------------- */

export function listCycleMetrics(params?: Params): Promise<CycleMetric[]> {
  return getList<CycleMetric>("/api/cycle-metrics", params);
}

export function recalculateCycleMetrics(cycleId: number): Promise<CycleMetric> {
  return postOne<CycleMetric>(`/api/cycle-metrics/recalculate/${cycleId}`, {});
}

export function listProfitShares(params?: Params): Promise<CycleProfitShare[]> {
  return getList<CycleProfitShare>("/api/cycle-profit-shares", params);
}

export async function listProfitShareEdits(cycleIds: number[]): Promise<CycleProfitShareEdit[]> {
  if (cycleIds.length === 0) return [];
  const { data } = await api.get<CycleProfitShareEdit[]>("/api/cycle-profit-share-edits", {
    params: { cycle_ids: cycleIds },
  });
  return data;
}

export function initializeProfitShares(cycleId: number): Promise<CycleProfitShare[]> {
  return postOne<CycleProfitShare[]>(`/api/cycle-profit-shares/initialize/${cycleId}`, {});
}

export function createProfitShare(payload: {
  cycle_id: number;
  stakeholder_role: string;
  share_count?: number | null;
  percentage: number;
  description?: string;
}): Promise<CycleProfitShare> {
  return postOne<CycleProfitShare>("/api/cycle-profit-shares", payload);
}

export function updateProfitShare(
  id: number,
  payload: Partial<CycleProfitShare>,
): Promise<CycleProfitShare> {
  return patchOne<CycleProfitShare>(`/api/cycle-profit-shares/${id}`, payload);
}

export function deleteProfitShare(id: number): Promise<void> {
  return remove(`/api/cycle-profit-shares/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Harvest, stocks and local buys                                             */
/* -------------------------------------------------------------------------- */

export function listStocks(params?: Params): Promise<Stock[]> {
  return getList<Stock>("/api/stocks", params);
}

export function getStock(id: number): Promise<Stock> {
  return getOne<Stock>(`/api/stocks/${id}`);
}

export function createStock(payload: {
  cycle_id: number;
  quantity_harvested_kg: number;
  quantity_remaining_kg?: number | null;
  quality_grade?: string;
}): Promise<Stock> {
  return postOne<Stock>("/api/stocks", payload);
}

export function updateStock(id: number, payload: Partial<Stock>): Promise<Stock> {
  return patchOne<Stock>(`/api/stocks/${id}`, payload);
}

export function deleteStock(id: number): Promise<void> {
  return remove(`/api/stocks/${id}`);
}

export function listLocalBuys(params?: Params): Promise<LocalBuy[]> {
  return getList<LocalBuy>("/api/local-buys", params);
}

export function createLocalBuy(payload: {
  stock_id: number;
  quantity: number;
  price_per_kg: number;
}): Promise<LocalBuy> {
  return postOne<LocalBuy>("/api/local-buys", payload);
}

/* -------------------------------------------------------------------------- */
/* Listings and offers                                                        */
/* -------------------------------------------------------------------------- */

export function listListings(params?: Params): Promise<Listing[]> {
  return getList<Listing>("/api/listings", params);
}

export function getListing(id: number): Promise<Listing> {
  return getOne<Listing>(`/api/listings/${id}`);
}

export function createListing(payload: {
  stock_id?: number;
  quantity_kg?: number;
  components?: Array<{
    stock_id: number;
    quantity_kg: number;
    puhunan_per_kg: number;
  }>;
  asking_price_per_kg: number;
  minimum_bid_per_kg?: number;
  is_transportation_avail?: boolean;
  status?: string;
}): Promise<Listing> {
  return postOne<Listing>("/api/listings", payload);
}

export function updateListing(id: number, payload: Partial<Listing>): Promise<Listing> {
  return patchOne<Listing>(`/api/listings/${id}`, payload);
}

export function deleteListing(id: number): Promise<void> {
  return remove(`/api/listings/${id}`);
}

export function listOffers(params?: Params): Promise<Offer[]> {
  return getList<Offer>("/api/offers", params);
}

export function getOffer(id: number): Promise<Offer> {
  return getOne<Offer>(`/api/offers/${id}`);
}

export function createOffer(payload: {
  listing_id: number;
  offered_price_per_kg: number;
  requested_quantity_kg?: number;
  valid_until?: string | null;
}): Promise<Offer> {
  return postOne<Offer>("/api/offers", payload);
}

export function updateOffer(id: number, payload: Partial<Offer>): Promise<Offer> {
  return patchOne<Offer>(`/api/offers/${id}`, payload);
}

export function updateOfferMatchmakerExpenses(
  id: number,
  payload: {
    estimated_transport_cost?: number | null;
    applicable_discount_amount?: number | null;
    other_selling_expenses?: number | null;
  },
): Promise<Offer> {
  return patchOne<Offer>(`/api/offers/${id}/matchmaker`, payload);
}

export function deleteOffer(id: number): Promise<void> {
  return remove(`/api/offers/${id}`);
}

export function adminUpdateListing(
  id: number,
  payload: {
    asking_price_per_kg?: number;
    is_transportation_avail?: boolean;
    status?: string;
    reason: string;
  },
): Promise<Listing> {
  return patchOne<Listing>(`/api/admin/marketplace/listings/${id}`, payload);
}

export function adminRejectOffer(id: number, reason: string): Promise<Offer> {
  return postOne<Offer>(`/api/admin/marketplace/offers/${id}/reject`, { reason });
}

export function adminUpdateDealTerms(
  id: number,
  payload: {
    delivery_date?: string | null;
    due_date?: string | null;
    payment_terms?: string | null;
    reason: string;
  },
): Promise<Deal> {
  return patchOne<Deal>(`/api/admin/marketplace/deals/${id}/terms`, payload);
}

export async function listAdminMarketplaceEdits(): Promise<AdminMarketplaceEdit[]> {
  const { data } = await api.get<{ data: AdminMarketplaceEdit[] }>("/api/admin/marketplace/edits", {
    params: { per_page: 50 },
  });
  return data.data;
}

/* -------------------------------------------------------------------------- */
/* Deals, adjustments, inspections and payments                               */
/* -------------------------------------------------------------------------- */

export function listDeals(params?: Params): Promise<Deal[]> {
  return getList<Deal>("/api/deals", params);
}

export function getDeal(id: number): Promise<Deal> {
  return getOne<Deal>(`/api/deals/${id}`);
}

export function createDeal(payload: {
  offer_id: number;
  awarded_quantity_kg?: number | null;
  delivery_date?: string | null;
}): Promise<Deal> {
  return postOne<Deal>("/api/deals", payload);
}

export function updateDeal(id: number, payload: Partial<Deal>): Promise<Deal> {
  return patchOne<Deal>(`/api/deals/${id}`, payload);
}

/** Reconcile due Interest rows without creating future-dated entries. */
export function syncDealInterest(id: number): Promise<Deal> {
  return postOne<Deal>(`/api/deals/${id}/sync-interest`, {});
}

export function resolveDeal(
  id: number,
  payload: {
    action: "cancel" | "lower_price" | "return_lot";
    reason: string;
    revised_price_per_kg?: number;
    record_inspection?: boolean;
    arrival_date?: string | null;
    inspection_status?: string;
    accepted?: boolean;
  },
): Promise<Deal> {
  return postOne<Deal>(`/api/deals/${id}/resolve`, payload);
}

export function deleteDeal(id: number): Promise<void> {
  return remove(`/api/deals/${id}`);
}

export function listDealDeliveries(params?: Params): Promise<DealDelivery[]> {
  return getList<DealDelivery>("/api/deal-deliveries", params);
}

export function createDealDelivery(payload: {
  deal_id: number;
  trip_number?: number;
  quantity_kg: number;
  vehicle?: string | null;
  driver?: string | null;
  departure_date?: string | null;
  arrival_date?: string | null;
  status?: "planned" | "in_transit" | "arrived" | "inspected" | "returned";
  inspection_status?: string | null;
  accepted?: boolean | null;
  notes?: string | null;
  damaged_kg?: number | null;
  missing_kg?: number | null;
  deduction_reason?: string | null;
  replaces_delivery_id?: number | null;
}): Promise<DealDelivery> {
  return postOne<DealDelivery>("/api/deal-deliveries", payload);
}

export function updateDealDelivery(
  id: number,
  payload: Partial<DealDelivery>,
): Promise<DealDelivery> {
  return patchOne<DealDelivery>(`/api/deal-deliveries/${id}`, payload);
}

export function deleteDealDelivery(id: number): Promise<void> {
  return remove(`/api/deal-deliveries/${id}`);
}

export function listDealInstallments(params?: Params): Promise<DealInstallment[]> {
  return getList<DealInstallment>("/api/deal-installments", params);
}

export function createDealInstallment(payload: {
  deal_id: number;
  amount: number;
  label?: string | null;
  due_date?: string | null;
  notes?: string | null;
}): Promise<DealInstallment> {
  return postOne<DealInstallment>("/api/deal-installments", payload);
}

export function updateDealInstallment(
  id: number,
  payload: Partial<DealInstallment>,
): Promise<DealInstallment> {
  return patchOne<DealInstallment>(`/api/deal-installments/${id}`, payload);
}

export function deleteDealInstallment(id: number): Promise<void> {
  return remove(`/api/deal-installments/${id}`);
}

export function listAdjustments(params?: Params): Promise<Adjustment[]> {
  return getList<Adjustment>("/api/adjustments", params);
}

export function createAdjustment(payload: {
  deal_id: number;
  original_price?: number | null;
  revised_price?: number | null;
  reason?: string;
}): Promise<Adjustment> {
  return postOne<Adjustment>("/api/adjustments", payload);
}

export function updateAdjustment(id: number, payload: Partial<Adjustment>): Promise<Adjustment> {
  return patchOne<Adjustment>(`/api/adjustments/${id}`, payload);
}

export function listInspections(params?: Params): Promise<DealInspection[]> {
  return getList<DealInspection>("/api/deal-inspections", params);
}

export function createInspection(payload: {
  deal_id: number;
  arrival_date?: string | null;
  inspection_status?: string;
  accepted?: boolean;
  status?: string;
  reason?: string | null;
  damaged_kg?: number | null;
  missing_kg?: number | null;
  deduction_reason?: string | null;
}): Promise<DealInspection> {
  return postOne<DealInspection>("/api/deal-inspections", payload);
}

export function updateInspection(
  id: number,
  payload: Partial<DealInspection>,
): Promise<DealInspection> {
  return patchOne<DealInspection>(`/api/deal-inspections/${id}`, payload);
}

export function listPayments(params?: Params): Promise<Payment[]> {
  return getList<Payment>("/api/payments", params);
}

export function createPayment(payload: {
  deal_id_local_id: number;
  payment_type?: string;
  amount: number;
  paid_in?: string;
  paid_at?: string | null;
  proof?: File | null;
}): Promise<Payment> {
  const { proof, ...fields } = payload;

  if (proof) {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== null) form.append(key, String(value));
    });
    form.append("proof", proof, proof.name);
    return postForm<Payment>("/api/payments", form);
  }

  return postOne<Payment>("/api/payments", fields);
}

export function uploadPaymentProof(id: number, proof: File): Promise<Payment> {
  const form = new FormData();
  form.append("proof", proof, proof.name);
  return postForm<Payment>(`/api/payments/${id}/proof`, form);
}

export async function removePaymentProof(id: number): Promise<Payment> {
  const { data } = await api.delete<Payment>(`/api/payments/${id}/proof`);
  return data;
}

export function deletePayment(id: number): Promise<void> {
  return remove(`/api/payments/${id}`);
}

export function createPayrexCheckout(
  id: number,
  payload: { amount: number; payment_type?: string },
): Promise<PayrexCheckoutResponse> {
  return postOne<PayrexCheckoutResponse>(`/api/deals/${id}/payrex-checkout`, payload);
}

export function confirmPayrexCheckout(paymentId: number): Promise<Deal> {
  return postOne<Deal>(`/api/payrex/checkout/${paymentId}/confirm`, {});
}

export function requestRefund(
  id: number,
  payload: { amount?: number; reason?: string } = {},
): Promise<Refund> {
  return postOne<Refund>(`/api/deals/${id}/request-refund`, payload);
}

export function recordRefund(
  id: number,
  payload: {
    amount: number;
    refunded_at?: string | null;
    refund_note?: string | null;
    via_payrex?: boolean;
  },
): Promise<Refund> {
  return postOne<Refund>(`/api/deals/${id}/refund`, payload);
}

/* -------------------------------------------------------------------------- */
/* Results and chats                                                          */
/* -------------------------------------------------------------------------- */

export function listResults(params?: Params): Promise<ResultRecord[]> {
  return getList<ResultRecord>("/api/results", params);
}

export function createResult(payload: {
  cycle_id: number;
  total_revenue?: number | null;
  total_transport_cost?: number | null;
  final_net_profit?: number | null;
}): Promise<ResultRecord> {
  return postOne<ResultRecord>("/api/results", payload);
}

export function updateResult(id: number, payload: Partial<ResultRecord>): Promise<ResultRecord> {
  return patchOne<ResultRecord>(`/api/results/${id}`, payload);
}

export function listChats(params?: Params): Promise<ChatMessage[]> {
  return getList<ChatMessage>("/api/chats", params);
}

export function conversation(userOne: number, userTwo: number): Promise<ChatMessage[]> {
  return getOne<ChatMessage[]>(`/api/chats/conversation/${userOne}/${userTwo}`);
}

export function sendChat(payload: {
  from_id: number;
  to_id: number;
  messages: string;
  time_stamp?: string | null;
  seen?: boolean;
  status?: string;
}): Promise<ChatMessage> {
  return postOne<ChatMessage>("/api/chats", payload);
}

export function markChatsSeen(
  fromId: number,
  toId: number,
): Promise<{ message: string }> {
  return postOne<{ message: string }>(`/api/chats/seen/${fromId}/${toId}`, {});
}

/* -------------------------------------------------------------------------- */
/* Farm businesses / role-based business management                            */
/* -------------------------------------------------------------------------- */

export async function listFarmBusinesses(): Promise<FarmBusiness[]> {
  const { data } = await api.get<{ data: FarmBusiness[] }>("/api/farm-businesses");
  return data.data;
}

export async function myBusinesses(): Promise<FarmBusiness[]> {
  const { data } = await api.get<{ data: FarmBusiness[] }>("/api/my-businesses");
  return data.data;
}

export async function getFarmBusiness(id: number): Promise<FarmBusiness> {
  const { data } = await api.get<{ data: FarmBusiness }>(`/api/farm-businesses/${id}`);
  return data.data;
}

export async function createFarmBusiness(payload: {
  business_name: string;
  municipality?: string | null;
  province?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<FarmBusiness> {
  const { data } = await api.post<{ data: FarmBusiness }>("/api/farm-businesses", payload);
  return data.data;
}

export async function listBusinessWorkers(businessId: number): Promise<Worker[]> {
  const { data } = await api.get<{ data: Worker[] }>(`/api/farm-businesses/${businessId}/workers`);
  return data.data;
}

export async function addBusinessWorker(
  businessId: number,
  payload: { name?: string; first_name?: string; middle_name?: string | null; last_name?: string; role_title?: string | null; salary?: number | null; status?: string },
): Promise<Worker> {
  const { data } = await api.post<{ data: Worker }>(`/api/farm-businesses/${businessId}/workers`, payload);
  return data.data;
}


/* -------------------------------------------------------------------------- */
/* Discount verifications                                                     */
/* -------------------------------------------------------------------------- */

export function listDiscountVerifications(params?: Params): Promise<DiscountVerification[]> {
  return getList<DiscountVerification>("/api/discount-verifications", params);
}

export function createDiscountVerification(payload: {
  discount_type: string;
  reference_number?: string | null;
  document_path?: string | null;
  notes?: string | null;
}): Promise<DiscountVerification> {
  return postOne<DiscountVerification>("/api/discount-verifications", payload);
}

export function reviewDiscountVerification(id: number, payload: {
  status: "approved" | "rejected";
  rejection_reason?: string | null;
  notes?: string | null;
}): Promise<DiscountVerification> {
  return patchOne<DiscountVerification>(`/api/discount-verifications/${id}/review`, payload);
}

export function deleteDiscountVerification(id: number): Promise<void> {
  return remove(`/api/discount-verifications/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export function listNotifications(params?: Params): Promise<AppNotification[]> {
  return getList<AppNotification>("/api/notifications", params);
}

export function createNotification(payload: {
  user_id?: number | null;
  type: string;
  title: string;
  body?: string | null;
  data?: Record<string, unknown> | null;
}): Promise<AppNotification> {
  return postOne<AppNotification>("/api/notifications", payload);
}

export function markNotificationRead(id: number): Promise<AppNotification> {
  return patchOne<AppNotification>(`/api/notifications/${id}/read`, {});
}

export function deleteNotification(id: number): Promise<void> {
  return remove(`/api/notifications/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Production templates                                                       */
/* -------------------------------------------------------------------------- */

export function listProductionTemplates(params?: Params): Promise<ProductionTemplate[]> {
  return getList<ProductionTemplate>("/api/production-templates", params);
}

export function createProductionTemplate(payload: Partial<ProductionTemplate>): Promise<ProductionTemplate> {
  return postOne<ProductionTemplate>("/api/production-templates", payload);
}

export function updateProductionTemplate(id: number, payload: Partial<ProductionTemplate>): Promise<ProductionTemplate> {
  return patchOne<ProductionTemplate>(`/api/production-templates/${id}`, payload);
}

export function deleteProductionTemplate(id: number): Promise<void> {
  return remove(`/api/production-templates/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Harvest yield references                                                   */
/* -------------------------------------------------------------------------- */

export function listHarvestYieldReferences(params?: Params): Promise<HarvestYieldReference[]> {
  return getList<HarvestYieldReference>("/api/harvest-yield-references", params);
}

export function importHarvestYieldReferencesCsv(
  file: File,
): Promise<{ imported: number; updated: number; total: number }> {
  const form = new FormData();
  form.append("file", file, file.name);
  return postForm("/api/harvest-yield-references/import", form);
}

export function createHarvestYieldReference(payload: Partial<HarvestYieldReference>): Promise<HarvestYieldReference> {
  return postOne<HarvestYieldReference>("/api/harvest-yield-references", payload);
}

export function updateHarvestYieldReference(id: number, payload: Partial<HarvestYieldReference>): Promise<HarvestYieldReference> {
  return patchOne<HarvestYieldReference>(`/api/harvest-yield-references/${id}`, payload);
}

export function validateHarvestYieldReference(id: number, payload: { is_validated: boolean; notes?: string | null }): Promise<HarvestYieldReference> {
  return patchOne<HarvestYieldReference>(`/api/harvest-yield-references/${id}/validate`, payload);
}

export function deleteHarvestYieldReference(id: number): Promise<void> {
  return remove(`/api/harvest-yield-references/${id}`);
}

export function getYieldForecastSettings(): Promise<YieldForecastSettings> {
  return getOne<YieldForecastSettings>("/api/yield-forecast-settings");
}

export function updateYieldForecastSettings(
  payload: YieldForecastSettings,
): Promise<YieldForecastSettings> {
  return putOne<YieldForecastSettings>("/api/yield-forecast-settings", payload);
}
