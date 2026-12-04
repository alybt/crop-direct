"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import {
  getCycle,
  initializeProfitShares,
  deleteProfitShare,
  listCycles,
  listDeals,
  listDocuments,
  listFarmBusinesses,
  listListings,
  listOffers,
  listProfitShareEdits,
  listProfitShares,
  listUsers,
  updateProfitShare,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  ALL_CYCLES,
  buildCycleScope,
  type CycleSelection,
} from "@/shared/lib/cycle-scope";
import type {
  Cycle,
  CycleProfitShare,
  CycleProfitShareEdit,
  Deal,
  DocumentRecord,
  FarmBusiness,
  Listing,
  Offer,
  User,
} from "@/shared/types";
import { cycleCropNamesLabel, currentCycle } from "@/shared/lib/cycles";
import {
  compactPeso,
  dateLabel,
  dateTimeLabel,
  displayName,
  kg,
  num,
  percent,
  peso,
} from "@/shared/lib/format";
import {
  cyclePerformance,
  dealStatusMix,
  expenseCategories,
  financialTotals,
  monthlyDealValue,
  profitShareAmount,
} from "@/features/analytics/lib/analytics-metrics";
import { FinancialReport } from "@/features/analytics/components/financial-report";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { BarChart, DonutChart, HorizontalBars } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import { Modal } from "@/shared/ui/modal";
import {
  BarChart as BarChartIcon,
  Calendar,
  CheckCircle,
  Handshake,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from "@/shared/ui/icons";

interface AnalyticsData {
  users: User[];
  documents: DocumentRecord[];
  cycles: Cycle[];
  deals: Deal[];
  listings: Listing[];
  offers: Offer[];
  businesses: FarmBusiness[];
  profitShares: CycleProfitShare[];
  profitShareEdits: CycleProfitShareEdit[];
}

const emptyData: AnalyticsData = {
  users: [],
  documents: [],
  cycles: [],
  deals: [],
  listings: [],
  offers: [],
  businesses: [],
  profitShares: [],
  profitShareEdits: [],
};

export function AnalyticsView() {
  const { user } = useAuth();
  return user ? (
    <AnalyticsWorkspace
      key={`${user.id}:${user.role}:${user.seller_status}:${user.managed_branch_id ?? ""}`}
      user={user}
    />
  ) : null;
}

function AnalyticsWorkspace({ user }: { user: User }) {
  const branchId = useBranchWorkspace();
  const isFarmOperator =
    user.role === "manager" || user.role === "farmer" || Boolean(branchId);

  const { data, setData, loading, error, refetch } = useAsync<AnalyticsData>(async () => {
    if (isFarmOperator) {
      const [cycles, deals, listings, offers] = await Promise.all([
        loadFullCycles(user.id, branchId),
        listDeals().catch(() => [] as Deal[]),
        listListings(),
        listOffers().catch(() => [] as Offer[]),
      ]);
      const ownCycles = cycles.filter((cycle) =>
        branchId ? cycle.branch_id === branchId : cycle.farmer_id === user.id,
      );
      const cycleIds = new Set(ownCycles.map((cycle) => cycle.id));
      const ownListings = listings.filter(
        (listing) =>
          (listing.stock?.cycle && cycleIds.has(listing.stock.cycle.id)) ||
          listing.components?.some(
            (component) => component.stock?.cycle && cycleIds.has(component.stock.cycle.id),
          ),
      );
      const listingIds = new Set(ownListings.map((listing) => listing.id));
      return {
        ...emptyData,
        cycles: ownCycles,
        listings: ownListings,
        offers: offers.filter((offer) => listingIds.has(offer.listing_id)),
        deals: deals.filter((deal) => deal.offer && listingIds.has(deal.offer.listing_id)),
      };
    }

    if (user.role === "admin") {
      const [cycleList, deals, businesses, profitShares, users, documents] = await Promise.all([
        listCycles(),
        listDeals(),
        listFarmBusinesses(),
        listProfitShares(),
        listUsers(),
        listDocuments(),
      ]);
      const [cycles, profitShareEdits] = await Promise.all([
        Promise.all(cycleList.map((cycle) => getCycle(cycle.id))),
        listProfitShareEdits(cycleList.map((cycle) => cycle.id)),
      ]);
      return { ...emptyData, users, documents, cycles, deals, businesses, profitShares, profitShareEdits };
    }

    return emptyData;
  }, [user.id, user.role, branchId, isFarmOperator]);

  const source = useMemo(() => data ?? emptyData, [data]);
  const [selection, setSelection] = useState<CycleSelection>(null);
  const cycleSignature = source.cycles
    .map((cycle) => cycle.id)
    .sort()
    .join(",");

  useEffect(() => {
    if (source.cycles.length === 0) {
      setSelection(null);
      return;
    }
    const preferred = currentCycle(source.cycles) ?? source.cycles[0];
    setSelection((current) =>
      current === ALL_CYCLES || source.cycles.some((cycle) => cycle.id === current)
        ? current
        : preferred.id,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleSignature]);

  const scope = useMemo(() => buildCycleScope(source, selection), [source, selection]);

  const performance = useMemo(() => cyclePerformance(scope), [scope]);
  const totals = useMemo(() => financialTotals(performance), [performance]);
  const expenseData = useMemo(() => expenseCategories(scope).slice(0, 8), [scope]);
  const statusData = useMemo(() => dealStatusMix(scope), [scope]);
  const monthlyData = useMemo(() => monthlyDealValue(scope), [scope]);

  const breakEvenHref = branchId ? `/break-even?branch_id=${branchId}` : "/break-even";
  const puhunanHref = branchId ? `/puhunan?branch_id=${branchId}` : "/puhunan";

  if (user.role === "buyer" && !branchId) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Financial analytics" title="Seller analytics" />
        <Alert tone="info" title="This workspace is for managers and administrators">
          Buyers can track offers and deals from the marketplace and deals pages.
        </Alert>
        <LinkButton href="/deals" size="sm">
          <Handshake size={14} /> View my deals
        </LinkButton>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Building your financial analytics…" />;
  }

  if (user.role === "admin") {
    return (
      <AdminFinancialAnalytics
        data={source}
        error={error}
        loading={loading}
        onRefresh={refetch}
        onProfitShareSaved={(updatedShare) => {
          setData((current) => current && ({
            ...current,
            profitShares: current.profitShares.map((share) =>
              share.id === updatedShare.id ? updatedShare : share,
            ),
          }));
          refetch();
        }}
        onProfitShareDeleted={(shareId) => {
          setData((current) => current && ({
            ...current,
            profitShares: current.profitShares.filter((share) => share.id !== shareId),
          }));
          refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Farm analytics"
        title="Profit, puhunan, and break-even trends"
        description="Understand every cycle after puhunan and transport, not just headline revenue."
        actions={
          <>
            {source.cycles.length > 0 ? (
              <div className="w-full sm:w-52">
                <Select
                  className="h-8 rounded-lg py-0 text-xs font-medium text-stone-600"
                  value={selection == null ? "" : String(selection)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSelection(value === ALL_CYCLES ? ALL_CYCLES : Number(value));
                  }}
                  aria-label="Filter analytics by cycle"
                >
                  <option value={ALL_CYCLES}>All cycles ({source.cycles.length})</option>
                  {source.cycles.map((cycle) => (
                    <option key={cycle.id} value={cycle.id}>
                      Cycle #{cycle.id} · {cycleCropNamesLabel(cycle)}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <LinkButton href={breakEvenHref} size="sm">
              <TrendingUp size={14} /> Break-even planner
            </LinkButton>
            {isFarmOperator ? (
              <FinancialReport
                user={user}
                source={source}
                branchId={branchId}
                dashboardSelection={selection}
                disabled={loading || Boolean(error) || !data}
              />
            ) : null}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load analytics">
          {error}
        </Alert>
      ) : null}

      {scope.isNone ? (
        <EmptyState
          icon={<Calendar size={22} />}
          title={source.cycles.length > 0 ? "No cycle selected" : "No cycle to analyze"}
          description={
            source.cycles.length > 0
              ? "Select a cycle from the filter above to view analytics."
              : "Create a production cycle to view analytics."
          }
        />
      ) : null}

      <div className={scope.isNone ? "hidden" : "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"}>
        <StatCard
          label="Revenue tracked"
          value={scope.isNone ? "—" : peso(totals.revenue)}
          hint="Results plus recorded deal value"
          icon={<Wallet size={17} />}
        />
        <StatCard
          label="Total puhunan"
          value={scope.isNone ? "—" : peso(totals.puhunan)}
          hint={`${scope.cycles.length} production cycle${scope.cycles.length === 1 ? "" : "s"}`}
          icon={<BarChartIcon size={17} />}
          tone="mango"
        />
        <StatCard
          label="True net profit"
          value={scope.isNone ? "—" : peso(totals.net)}
          hint={`${percent(totals.margin)} margin after costs`}
          icon={<CheckCircle size={17} />}
          tone="blue"
        />
        <StatCard
          label="Return on puhunan"
          value={scope.isNone ? "—" : percent(totals.returnOnInvestment)}
          hint="Net profit ÷ total puhunan"
          icon={<TrendingUp size={17} />}
          tone="violet"
        />
      </div>

      {scope.isNone ? null : performance.length === 0 ? (
        <EmptyState
          icon={<BarChartIcon size={22} />}
          title="No cycle data yet"
          description="Create a production cycle, record puhunan expenses, and complete a harvest to see analytics."
          action={
            <LinkButton href={puhunanHref} size="sm">
              Open Puhunan tracker
            </LinkButton>
          }
        />
      ) : (
        <>
          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Net profit by cycle</CardTitle>
                  <p className="mt-1 text-sm text-stone-500">
                    Final net profit where a result exists; projected otherwise.
                  </p>
                </div>
                <Badge tone="emerald">{peso(totals.net)} total</Badge>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={performance.map((entry) => ({
                    label: dateLabel(entry.cycle.date_from).replace(/, \d{4}$/, ""),
                    value: entry.net,
                    color: entry.net >= 0 ? "#15803d" : "#dc2626",
                  }))}
                  height={220}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Where puhunan goes</CardTitle>
              </CardHeader>
              <CardContent>
                <DonutChart
                  data={expenseData}
                  centerLabel="puhunan"
                  centerValue={compactPeso(totals.puhunan)}
                  size={168}
                  thickness={18}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Expense categories</CardTitle>
              </CardHeader>
              <CardContent>
                <HorizontalBars data={expenseData} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Deal value by delivery month</CardTitle>
                <Badge tone="blue">{scope.deals.length} deals</Badge>
              </CardHeader>
              <CardContent>
                {monthlyData.length === 0 ? (
                  <p className="text-sm text-stone-500">No delivery dates recorded yet.</p>
                ) : (
                  <BarChart data={monthlyData} height={180} formatter={compactPeso} />
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cycle performance</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Revenue, puhunan, and net profit per production cycle.
                </p>
              </div>
              <Badge tone="stone">
                <Calendar size={12} /> {performance.length} cycles
              </Badge>
            </CardHeader>
            <CardContent className="px-0 pb-0 pt-3">
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Cycle</TH>
                    <TH>Yield</TH>
                    <TH>Puhunan</TH>
                    <TH>Revenue</TH>
                    <TH>Net profit</TH>
                    <TH>ROI</TH>
                    <TH>Deals</TH>
                  </TR>
                </THead>
                <TBody>
                  {performance.map((entry) => (
                    <TR key={entry.cycle.id}>
                      <TD>
                        <p className="font-semibold text-stone-900">
                          {cycleCropNamesLabel(entry.cycle)} · #{entry.cycle.id}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {dateLabel(entry.cycle.date_from)} → {dateLabel(entry.cycle.date_to)}
                        </p>
                      </TD>
                      <TD>
                        <p className="font-medium">{kg(entry.harvested)}</p>
                        <p className="text-[11px] text-stone-400">{kg(entry.remaining)} remaining</p>
                      </TD>
                      <TD>{peso(entry.puhunan)}</TD>
                      <TD>{peso(entry.revenue)}</TD>
                      <TD>
                        <p
                          className={`font-semibold ${
                            entry.net >= 0 ? "text-emerald-700" : "text-red-600"
                          }`}
                        >
                          {peso(entry.net)}
                        </p>
                        <p className="text-[11px] text-stone-400">{percent(entry.margin)} margin</p>
                      </TD>
                      <TD>{percent(entry.returnOnInvestment)}</TD>
                      <TD>{entry.deals}</TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </CardContent>
          </Card>

          <ProfitSharingCard
            cycle={scope.selectedCycle}
            netByCycle={Object.fromEntries(
              performance.map((entry) => [entry.cycle.id, entry.net]),
            )}
          />

          <Card>
            <CardHeader>
              <CardTitle>Deal status mix</CardTitle>
            </CardHeader>
            <CardContent>
              <DonutChart data={statusData} centerLabel="deals" size={168} thickness={18} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

type DateFilterMode = "custom" | "monthly" | "annual";
interface DateBounds {
  from: string | null;
  to: string | null;
}

function selectedDateBounds(
  mode: DateFilterMode,
  from: string,
  to: string,
  month: string,
  year: string,
): DateBounds {
  if (mode === "custom") {
    return { from: from || null, to: to || null };
  }
  if (mode === "monthly") {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) return { from: null, to: null };
    const monthNumber = Number(match[2]);
    if (monthNumber < 1 || monthNumber > 12) return { from: null, to: null };
    const lastDay = new Date(Number(match[1]), monthNumber, 0).getDate();
    return {
      from: `${match[1]}-${match[2]}-01`,
      to: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
    };
  }
  if (!/^\d{4}$/.test(year)) return { from: null, to: null };
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

function isWithinBounds(value: string | null | undefined, bounds: DateBounds): boolean {
  if (!bounds.from && !bounds.to) return true;
  const date = value?.slice(0, 10);
  if (!date) return false;
  return (!bounds.from || date >= bounds.from) && (!bounds.to || date <= bounds.to);
}

function cycleOverlapsBounds(cycle: Cycle, bounds: DateBounds): boolean {
  if (!bounds.from && !bounds.to) return true;
  const start = (cycle.starting_date ?? cycle.date_from)?.slice(0, 10);
  const end = (cycle.end_date ?? cycle.date_to ?? start)?.slice(0, 10);
  if (!start || !end) return false;
  return (!bounds.to || start <= bounds.to) && (!bounds.from || end >= bounds.from);
}

function monthlyDealCounts(deals: Deal[], bounds: DateBounds) {
  const counts = new Map<string, number>();
  for (const deal of deals) {
    const date = deal.delivery_date?.slice(0, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const month = date.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  const observedMonths = [...counts.keys()].sort();
  const firstMonth =
    bounds.from?.slice(0, 7) ?? observedMonths[0] ?? bounds.to?.slice(0, 7);
  const lastMonth =
    bounds.to?.slice(0, 7) ?? observedMonths[observedMonths.length - 1] ?? bounds.from?.slice(0, 7);
  if (!firstMonth || !lastMonth || firstMonth > lastMonth) return [];

  const months: string[] = [];
  let [currentYear, currentMonth] = firstMonth.split("-").map(Number);
  const [lastYear, lastMonthNumber] = lastMonth.split("-").map(Number);
  while (currentYear < lastYear || (currentYear === lastYear && currentMonth <= lastMonthNumber)) {
    months.push(`${currentYear}-${String(currentMonth).padStart(2, "0")}`);
    currentMonth += 1;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear += 1;
    }
  }

  return months.map((month) => ({
    month,
    label: new Intl.DateTimeFormat("en-PH", {
      month: "long",
      year: "numeric",
    }).format(new Date(`${month}-15T12:00:00`)),
    count: counts.get(month) ?? 0,
  }));
}

function businessForCycle(cycle: Cycle, businesses: FarmBusiness[]): FarmBusiness | undefined {
  const businessId = cycle.farm_planting?.business_id;
  if (businessId != null) {
    const business = businesses.find((item) => item.id === businessId);
    if (business) return business;
  }
  const branchId = cycle.farm_planting?.branch_id;
  if (branchId == null) return undefined;
  return businesses.find((business) => business.branches?.some((branch) => branch.id === branchId));
}

interface ShareCycleEntry {
  cycleId: number;
  ownerPercentage: number | null;
  teamPercentage: number | null;
  configured: boolean;
  ownerShares: CycleProfitShare[];
  teamShares: CycleProfitShare[];
}

interface BusinessShareRow {
  id: string;
  businessName: string;
  ownerName: string;
  cycles: ShareCycleEntry[];
}

function businessShareRows(
  cycles: Cycle[],
  businesses: FarmBusiness[],
  shares: CycleProfitShare[],
): BusinessShareRow[] {
  const sharesByCycle = new Map<number, CycleProfitShare[]>();
  for (const share of shares) {
    const current = sharesByCycle.get(share.cycle_id) ?? [];
    current.push(share);
    sharesByCycle.set(share.cycle_id, current);
  }

  const rows = new Map<string, BusinessShareRow>();
  for (const cycle of cycles) {
    const business = businessForCycle(cycle, businesses);
    const id = business ? `business-${business.id}` : `seller-${cycle.farmer_id}`;
    let row = rows.get(id);
    if (!row) {
      row = {
        id,
        businessName: business?.business_name ?? cycle.farmer?.company_name ?? "Independent seller",
        ownerName: business?.owner
          ? displayName(business.owner)
          : cycle.farmer
            ? displayName(cycle.farmer)
            : "Owner not available",
        cycles: [],
      };
      rows.set(id, row);
    }

    const cycleShares = sharesByCycle.get(cycle.id) ?? [];
    const ownerShares = cycleShares.filter((share) =>
      share.stakeholder_role.toLowerCase().includes("owner"),
    );
    const teamShares = cycleShares.filter(
      (share) => !share.stakeholder_role.toLowerCase().includes("owner"),
    );
    row.cycles.push({
      cycleId: cycle.id,
      ownerPercentage:
        ownerShares.length > 0
          ? ownerShares.reduce((total, share) => total + num(share.percentage), 0)
          : null,
      teamPercentage:
        teamShares.length > 0
          ? teamShares.reduce((total, share) => total + num(share.percentage), 0)
          : null,
      configured: cycleShares.length > 0,
      ownerShares,
      teamShares,
    });
  }
  return [...rows.values()].sort((a, b) => a.businessName.localeCompare(b.businessName));
}

function SharePercentages({
  cycles,
  field,
  onEdit,
  onDelete,
  deletingShareId,
}: {
  cycles: ShareCycleEntry[];
  field: "ownerPercentage" | "teamPercentage";
  onEdit: (share: CycleProfitShare) => void;
  onDelete: (share: CycleProfitShare) => void;
  deletingShareId: number | null;
}) {
  if (cycles.length === 0) return <span className="text-stone-400">No cycles</span>;
  return (
    <div className="space-y-1">
      {cycles.map((cycle) => {
        const cycleShares = field === "ownerPercentage" ? cycle.ownerShares : cycle.teamShares;
        return (
          <div key={cycle.cycleId} className="min-w-40">
            <p className="whitespace-nowrap">
              <span className="font-semibold text-stone-900">
                {cycle.configured && cycle[field] !== null ? percent(cycle[field]) : "Not configured"}
              </span>
              <span className="ml-1.5 text-[11px] text-stone-400">Cycle #{cycle.cycleId}</span>
            </p>
            {cycleShares.map((share) => (
              <div key={share.id} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <button
                  type="button"
                  onClick={() => onEdit(share)}
                  className="max-w-full truncate text-left text-xs font-medium text-brand-700 hover:text-brand-900"
                >
                  Edit {share.stakeholder_role}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(share)}
                  disabled={deletingShareId !== null}
                  aria-label={`Delete ${share.stakeholder_role} share`}
                  className="text-xs font-medium text-red-600 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {deletingShareId === share.id ? "Deleting…" : "Delete"}
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function profitShareEditChanges(edit: CycleProfitShareEdit) {
  const labels: Record<string, string> = {
    stakeholder_role: "Stakeholder",
    share_count: "Share count",
    percentage: "Percentage",
    description: "Description",
  };
  return Object.keys(labels)
    .filter((field) => String(edit.old_values[field] ?? "") !== String(edit.new_values[field] ?? ""))
    .map((field) => {
      const oldValue = edit.old_values[field];
      const newValue = edit.new_values[field];
      const format = (value: string | number | boolean | null | undefined) => {
        if (value == null || value === "") return "—";
        return field === "percentage" ? percent(String(value)) : String(value);
      };
      return {
        label: labels[field],
        oldValue: format(oldValue),
        newValue: format(newValue),
      };
    });
}

function AdminFinancialAnalytics({
  data,
  error,
  loading,
  onRefresh,
  onProfitShareSaved,
  onProfitShareDeleted,
}: {
  data: AnalyticsData;
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
  onProfitShareSaved: (share: CycleProfitShare) => void;
  onProfitShareDeleted: (shareId: number) => void;
}) {
  const { toast } = useToast();
  const currentDate = new Date();
  const [mode, setMode] = useState<DateFilterMode>("custom");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState(
    `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}`,
  );
  const [year, setYear] = useState(String(currentDate.getFullYear()));
  const [editingShare, setEditingShare] = useState<CycleProfitShare | null>(null);
  const [shareForm, setShareForm] = useState({
    stakeholder_role: "",
    share_count: "",
    percentage: "",
    description: "",
  });
  const [savingShare, setSavingShare] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingShareId, setDeletingShareId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const bounds = selectedDateBounds(mode, from, to, month, year);
  const invalidRange = Boolean(bounds.from && bounds.to && bounds.from > bounds.to);

  const years = [...new Set([
    String(currentDate.getFullYear()),
    ...data.cycles.flatMap((cycle) => [
      (cycle.starting_date ?? cycle.date_from)?.slice(0, 4),
      (cycle.end_date ?? cycle.date_to)?.slice(0, 4),
    ]),
    ...data.deals.map((deal) => deal.delivery_date?.slice(0, 4)),
  ].filter((value): value is string => Boolean(value)))].sort((a, b) => b.localeCompare(a));

  const filteredCycles = invalidRange
    ? []
    : data.cycles.filter((cycle) => cycleOverlapsBounds(cycle, bounds));
  const rangeActive = Boolean(bounds.from || bounds.to);
  const filteredDeals = invalidRange
    ? []
    : data.deals.filter(
        (deal) => !rangeActive || isWithinBounds(deal.delivery_date, bounds),
      );
  const scope = buildCycleScope(
    {
      cycles: filteredCycles,
      deals: filteredDeals,
      listings: data.listings,
      offers: data.offers,
    },
    ALL_CYCLES,
  );
  const performance = cyclePerformance(scope);
  const totals = financialTotals(performance);
  const dealCounts = monthlyDealCounts(filteredDeals, bounds);
  const monthlyDealTotal = dealCounts.reduce((total, entry) => total + entry.count, 0);
  const shares = data.profitShares.filter((share) =>
    filteredCycles.some((cycle) => cycle.id === share.cycle_id),
  );
  const shareRows = businessShareRows(filteredCycles, data.businesses, shares);
  const filteredCycleIds = new Set(filteredCycles.map((cycle) => cycle.id));
  const shareEditHistory = data.profitShareEdits.filter(
    (edit) => edit.cycle_id != null && filteredCycleIds.has(edit.cycle_id),
  );

  function openShareEditor(share: CycleProfitShare) {
    setEditingShare(share);
    setShareForm({
      stakeholder_role: share.stakeholder_role,
      share_count: share.share_count == null ? "" : String(share.share_count),
      percentage: String(num(share.percentage)),
      description: share.description ?? "",
    });
    setEditError(null);
  }

  async function handleShareSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingShare) return;
    setSavingShare(true);
    setEditError(null);
    try {
      const updated = await updateProfitShare(editingShare.id, {
        stakeholder_role: shareForm.stakeholder_role.trim(),
        share_count: shareForm.share_count === "" ? null : Number(shareForm.share_count),
        percentage: Number(shareForm.percentage),
        description: shareForm.description.trim() || null,
      });
      onProfitShareSaved(updated);
      setEditingShare(null);
      toast({ title: "Profit share updated", variant: "success" });
    } catch (reason: unknown) {
      setEditError(getErrorMessage(reason));
    } finally {
      setSavingShare(false);
    }
  }

  async function handleShareDelete(share: CycleProfitShare) {
    if (!window.confirm(
      `Delete "${share.stakeholder_role}" from Cycle #${share.cycle_id}? This will be recorded in edit history.`,
    )) {
      return;
    }

    setDeletingShareId(share.id);
    setDeleteError(null);
    try {
      await deleteProfitShare(share.id);
      onProfitShareDeleted(share.id);
      toast({ title: "Profit share deleted", variant: "success" });
    } catch (reason: unknown) {
      setDeleteError(getErrorMessage(reason));
    } finally {
      setDeletingShareId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform analytics"
        title="Financial Analytics"
        description="Profit, puhunan, delivered deals, cycle performance, and profit shares across businesses."
        actions={
          <Button variant="outline" size="sm" onClick={onRefresh} loading={loading}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load analytics">
          {error}
        </Alert>
      ) : null}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Date filter">
            <Select value={mode} onChange={(event) => setMode(event.target.value as DateFilterMode)}>
              <option value="custom">Custom date range</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </Select>
          </Field>
          {mode === "custom" ? (
            <>
              <Field label="From">
                <Input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </Field>
              <Field label="To">
                <Input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(event) => setTo(event.target.value)}
                />
              </Field>
            </>
          ) : mode === "monthly" ? (
            <Field label="Month">
              <Input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
            </Field>
          ) : (
            <Field label="Year">
              <Select value={year} onChange={(event) => setYear(event.target.value)}>
                {years.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </Select>
            </Field>
          )}
        </CardContent>
      </Card>

      {invalidRange ? (
        <Alert tone="error" title="Invalid date range">
          The start date must be on or before the end date.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Total net profit"
          value={peso(totals.net)}
          hint="Across all businesses; final where recorded, estimated otherwise"
          icon={<CheckCircle size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Total puhunan"
          value={peso(totals.puhunan)}
          hint="Across all cycles overlapping the selected dates"
          icon={<Wallet size={17} />}
          tone="mango"
        />
      </div>

      <Alert tone="info" title="Date filter">
        Cycle profit and puhunan are full-cycle totals for cycles overlapping the selected dates.
        Deals are counted by delivery date.
      </Alert>

      {deleteError ? (
        <Alert tone="error" title="Could not delete profit share">
          {deleteError}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Deals by month</CardTitle>
            <p className="mt-1 text-sm text-stone-500">Count of deals by delivery month.</p>
          </div>
          <Badge tone="blue">{monthlyDealTotal} dated deals in period</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {dealCounts.length === 0 ? (
            <EmptyState
              icon={<Handshake size={22} />}
              title="No delivered deals in this period"
              description="Deals with a delivery date will be counted here by month."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Month</TH>
                  <TH className="text-right">Deals</TH>
                </TR>
              </THead>
              <TBody>
                {dealCounts.map((entry) => (
                  <TR key={entry.month}>
                    <TD className="font-medium">{entry.label}</TD>
                    <TD className="text-right font-semibold">{entry.count}</TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Cycle Performance</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Yield, puhunan, net profit, return on investment, and deals per cycle.
            </p>
          </div>
          <Badge tone="stone">{performance.length} cycles</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {performance.length === 0 ? (
            <EmptyState
              icon={<BarChartIcon size={22} />}
              title="No cycles in this period"
              description="Choose another date range to view cycle performance."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Cycle</TH>
                  <TH>Yield (kg)</TH>
                  <TH>Puhunan</TH>
                  <TH>Net profit</TH>
                  <TH>ROI</TH>
                  <TH>Deals</TH>
                </TR>
              </THead>
              <TBody>
                {performance.map((entry) => {
                  const business = businessForCycle(entry.cycle, data.businesses);
                  return (
                    <TR key={entry.cycle.id}>
                      <TD>
                        <p className="font-semibold text-stone-900">
                          {entry.cycle.crop?.crop_name ?? "Crop"} · #{entry.cycle.id}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {business?.business_name ?? entry.cycle.farmer?.company_name ?? "Independent seller"}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {dateLabel(entry.cycle.starting_date ?? entry.cycle.date_from)} →{" "}
                          {dateLabel(entry.cycle.end_date ?? entry.cycle.date_to)}
                        </p>
                      </TD>
                      <TD>{kg(entry.yieldKg)}</TD>
                      <TD>{peso(entry.puhunan)}</TD>
                      <TD className={entry.net >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-red-600"}>
                        {peso(entry.net)}
                      </TD>
                      <TD>{percent(entry.returnOnInvestment)}</TD>
                      <TD>{entry.deals}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>List of Profit Sharing</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Percentages are shown per cycle when a business has multiple cycles.
            </p>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {shareRows.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="No business cycles in this period"
              description="Profit-sharing records are linked to production cycles."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Business Name</TH>
                  <TH>Owner: Percentage</TH>
                  <TH>Manager &amp; workers: Percentage</TH>
                </TR>
              </THead>
              <TBody>
                {shareRows.map((row) => (
                  <TR key={row.id}>
                    <TD>
                      <p className="font-semibold text-stone-900">{row.businessName}</p>
                      <p className="text-[11px] text-stone-500">Owner: {row.ownerName}</p>
                    </TD>
                    <TD>
                      <SharePercentages
                        cycles={row.cycles}
                        field="ownerPercentage"
                        onEdit={openShareEditor}
                        onDelete={handleShareDelete}
                        deletingShareId={deletingShareId}
                      />
                    </TD>
                    <TD>
                      <SharePercentages
                        cycles={row.cycles}
                        field="teamPercentage"
                        onEdit={openShareEditor}
                        onDelete={handleShareDelete}
                        deletingShareId={deletingShareId}
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
        <div className="px-5 pb-4">
          <p className="text-xs text-stone-500">
            Owner-labeled shares are listed as Owner; all other saved stakeholder shares—including
            the current combined spray-team and financier share—are grouped as Manager &amp; workers.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Profit Share Edit History</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Changes for cycles included by the date filter, with editor and edit time.
            </p>
          </div>
          <Badge tone="stone">{shareEditHistory.length} edits</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {shareEditHistory.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="No profit-share edits in this period"
              description="Saved changes will be recorded here."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Business / Cycle</TH>
                  <TH>Edited by</TH>
                  <TH>Edited at</TH>
                  <TH>Changes</TH>
                </TR>
              </THead>
              <TBody>
                {shareEditHistory.map((edit) => {
                  const cycle = data.cycles.find((entry) => entry.id === edit.cycle_id);
                  const business = cycle ? businessForCycle(cycle, data.businesses) : undefined;
                  const changes = profitShareEditChanges(edit);
                  return (
                    <TR key={edit.id}>
                      <TD>
                        <p className="font-semibold text-stone-900">
                          {business?.business_name ?? cycle?.farmer?.company_name ?? "Independent seller"}
                        </p>
                        <p className="text-xs text-stone-500">
                          {cycle?.crop?.crop_name ?? "Cycle"} · #{edit.cycle_id}
                        </p>
                      </TD>
                      <TD>{edit.editor ? displayName(edit.editor) : "Deleted account"}</TD>
                      <TD className="whitespace-nowrap">{dateTimeLabel(edit.created_at)}</TD>
                      <TD>
                        <div className="space-y-1">
                          {edit.new_values.deleted === true ? (
                            <p className="text-xs font-semibold text-red-600">Share deleted</p>
                          ) : null}
                          {changes.map((change) => (
                            <p key={change.label} className="text-xs text-stone-600">
                              <span className="font-medium text-stone-800">{change.label}:</span>{" "}
                              <span>{change.oldValue}</span>
                              <span className="mx-1 text-stone-400">→</span>
                              <span>{change.newValue}</span>
                            </p>
                          ))}
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Modal
        open={editingShare !== null}
        onClose={() => {
          if (!savingShare) setEditingShare(null);
        }}
        title="Edit profit share"
        description={editingShare ? `Cycle #${editingShare.cycle_id}` : undefined}
        dismissible={!savingShare}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingShare(null)}
              disabled={savingShare}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="profit-share-edit-form"
              size="sm"
              loading={savingShare}
            >
              Save changes
            </Button>
          </>
        }
      >
        {editError ? <Alert tone="error" className="mb-4">{editError}</Alert> : null}
        <form id="profit-share-edit-form" className="space-y-4" onSubmit={handleShareSave}>
          <Field label="Stakeholder" required>
            <Input
              required
              maxLength={150}
              value={shareForm.stakeholder_role}
              onChange={(event) =>
                setShareForm((current) => ({ ...current, stakeholder_role: event.target.value }))
              }
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Share count">
              <Input
                type="number"
                min={0}
                step={1}
                value={shareForm.share_count}
                onChange={(event) =>
                  setShareForm((current) => ({ ...current, share_count: event.target.value }))
                }
              />
            </Field>
            <Field label="Profit percentage" required hint="Enter a value from 0 to 100.">
              <Input
                type="number"
                min={0}
                max={100}
                step={0.01}
                required
                value={shareForm.percentage}
                onChange={(event) =>
                  setShareForm((current) => ({ ...current, percentage: event.target.value }))
                }
              />
            </Field>
          </div>
          <Field label="Description">
            <Textarea
              value={shareForm.description}
              onChange={(event) =>
                setShareForm((current) => ({ ...current, description: event.target.value }))
              }
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

function ProfitSharingCard({
  cycle,
  netByCycle,
}: {
  cycle: Cycle | null;
  netByCycle: Record<number, number>;
}) {
  const { toast } = useToast();
  const [shares, setShares] = useState<CycleProfitShare[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cycleId = cycle?.id ?? null;

  useEffect(() => {
    let active = true;
    setError(null);

    if (!cycleId) {
      setShares([]);
      return;
    }

    listProfitShares({ cycle_id: cycleId })
      .then((items) => {
        if (active) setShares(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason));
      });

    return () => {
      active = false;
    };
  }, [cycleId]);

  const cycleShares = shares.filter((share) => share.cycle_id === cycleId);
  const net = cycleId ? (netByCycle[cycleId] ?? 0) : 0;
  const totalPercentage = cycleShares.reduce((sum, share) => sum + num(share.percentage), 0);

  async function handleInitialize() {
    if (!cycle) return;
    setBusy(true);
    setError(null);
    try {
      const created = await initializeProfitShares(cycle.id);
      setShares(created);
      toast({ title: "Default profit split loaded", variant: "success" });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Profit sharing</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Interview rule: 1 share for the tree owner, 4 for the spray team and financier.
          </p>
        </div>
        <Badge tone={Math.abs(totalPercentage - 100) < 0.01 ? "emerald" : "amber"}>
          {percent(totalPercentage)} allocated
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        {!cycle ? (
          <div className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">
            Select a specific production cycle from the filter above to view or initialize its
            profit-sharing split.
          </div>
        ) : cycleShares.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-stone-50 p-4">
            <p className="text-sm text-stone-500">
              No share breakdown saved for this cycle. Load the default 1 : 4 split to begin.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleInitialize}
              loading={busy}
              disabled={!cycle}
            >
              Load default split
            </Button>
          </div>
        ) : (
          <TableWrap>
            <THead>
              <TR>
                <TH>Stakeholder</TH>
                <TH>Shares</TH>
                <TH className="text-right">Share of profit</TH>
                <TH className="text-right">Amount from net</TH>
              </TR>
            </THead>
            <TBody>
              {cycleShares.map((share) => {
                const amount = profitShareAmount(net, share);
                return (
                  <TR key={share.id}>
                    <TD>
                      <p className="font-medium text-stone-800">{share.stakeholder_role}</p>
                      {share.description ? (
                        <p className="text-[11px] text-stone-400">{share.description}</p>
                      ) : null}
                    </TD>
                    <TD>{share.share_count ?? "—"}</TD>
                    <TD className="text-right font-semibold">{percent(share.percentage)}</TD>
                    <TD
                      className={`text-right font-semibold ${
                        amount >= 0 ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {peso(amount)}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </TableWrap>
        )}

        <Alert tone="info" title="Rules from the interview">
          Sprayers paid daily wages receive no share. If the season fails, the tree owner&apos;s
          share absorbs the shortfall first. Profit is divided by the shares the financier has
          booked.
        </Alert>
      </CardContent>
    </Card>
  );
}