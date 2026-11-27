import { api } from "@/shared/api/client";
import type {
  Adjustment,
  ChatMessage,
  Crop,
  Cycle,
  CycleCalculator,
  Deal,
  DealInspection,
  DocumentRecord,
  Expense,
  Listing,
  LocalBuy,
  Offer,
  Payment,
  ResultRecord,
  Role,
  Stock,
  User,
  Worker,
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

export function createUser(payload: {
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  email: string;
  password: string;
  role: Role;
  verification?: string | null;
}): Promise<User> {
  return postOne<User>("/api/users", payload);
}

export function deleteUser(id: number): Promise<void> {
  return remove(`/api/users/${id}`);
}

export function listDocuments(params?: Params): Promise<DocumentRecord[]> {
  return getList<DocumentRecord>("/api/documents", params);
}

export function createDocument(payload: {
  user_id: number;
  document_type: string;
  status?: string;
  verified_at?: string | null;
}): Promise<DocumentRecord> {
  return postOne<DocumentRecord>("/api/documents", payload);
}

export function updateDocument(
  id: number,
  payload: Partial<DocumentRecord>,
): Promise<DocumentRecord> {
  return patchOne<DocumentRecord>(`/api/documents/${id}`, payload);
}

export function deleteDocument(id: number): Promise<void> {
  return remove(`/api/documents/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Crops, cycles and calculators                                              */
/* -------------------------------------------------------------------------- */

export function listCrops(params?: Params): Promise<Crop[]> {
  return getList<Crop>("/api/crops", params);
}

export function createCrop(crop_name: string): Promise<Crop> {
  return postOne<Crop>("/api/crops", { crop_name });
}

export function listCycles(params?: Params): Promise<Cycle[]> {
  return getList<Cycle>("/api/cycles", params);
}

export function getCycle(id: number): Promise<Cycle> {
  return getOne<Cycle>(`/api/cycles/${id}`);
}

export function createCycle(payload: {
  crop_id: number;
  farmer_id: number;
  tree_count?: number | null;
  total_puhunan?: number | null;
  status?: string;
  target_profit?: number | null;
  date_from?: string | null;
  date_to?: string | null;
}): Promise<Cycle> {
  return postOne<Cycle>("/api/cycles", payload);
}

export function updateCycle(id: number, payload: Partial<Cycle>): Promise<Cycle> {
  return patchOne<Cycle>(`/api/cycles/${id}`, payload);
}

export function deleteCycle(id: number): Promise<void> {
  return remove(`/api/cycles/${id}`);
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

type WorkerNameInput = { first_name: string; last_name: string } | { name: string };

export function createWorker(payload: WorkerNameInput & { salary?: number | null }): Promise<Worker> {
  return postOne<Worker>("/api/workers", payload);
}

export function updateWorker(id: number, payload: Partial<Worker>): Promise<Worker> {
  return patchOne<Worker>(`/api/workers/${id}`, payload);
}

export function deleteWorker(id: number): Promise<void> {
  return remove(`/api/workers/${id}`);
}

export function listExpenses(params?: Params): Promise<Expense[]> {
  return getList<Expense>("/api/expenses", params);
}

export function createExpense(payload: {
  cycle_id: number;
  category?: string;
  worker_id?: number | null;
  amount: number;
  expense_date?: string | null;
  input_date?: string | null;
}): Promise<Expense> {
  return postOne<Expense>("/api/expenses", payload);
}

export function updateExpense(id: number, payload: Partial<Expense>): Promise<Expense> {
  return patchOne<Expense>(`/api/expenses/${id}`, payload);
}

export function deleteExpense(id: number): Promise<void> {
  return remove(`/api/expenses/${id}`);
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
  stock_id: number;
  quantity_kg: number;
  asking_price_per_kg: number;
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
  buyer_id: number;
  listing_id: number;
  offered_price_per_kg: number;
  valid_until?: string | null;
  status?: string;
  verification?: string;
}): Promise<Offer> {
  return postOne<Offer>("/api/offers", payload);
}

export function updateOffer(id: number, payload: Partial<Offer>): Promise<Offer> {
  return patchOne<Offer>(`/api/offers/${id}`, payload);
}

export function deleteOffer(id: number): Promise<void> {
  return remove(`/api/offers/${id}`);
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
  agreed_price_per_kg?: number;
  agree_price_per_kg?: number;
  delivery_date?: string | null;
  status?: string;
}): Promise<Deal> {
  return postOne<Deal>("/api/deals", payload);
}

export function updateDeal(id: number, payload: Partial<Deal>): Promise<Deal> {
  return patchOne<Deal>(`/api/deals/${id}`, payload);
}

export function deleteDeal(id: number): Promise<void> {
  return remove(`/api/deals/${id}`);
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
}): Promise<Payment> {
  return postOne<Payment>("/api/payments", payload);
}

export function deletePayment(id: number): Promise<void> {
  return remove(`/api/payments/${id}`);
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

export function markChatsSeen(fromId: number, toId: number): Promise<{ message: string }> {
  return postOne<{ message: string }>(`/api/chats/seen/${fromId}/${toId}`, {});
}
