"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import {
  getCycle,
  initializeProfitShares,
  listCycles,
  listDeals,
  listDocuments,
  listListings,
  listOffers,
  listProfitShares,
  listUsers,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  ALL_CYCLES,
  buildCycleScope,
  type CycleScope,
  type CycleSelection,
} from "@/shared/lib/cycle-scope";
import type {
  Cycle,
  CycleProfitShare,
  Deal,
  DocumentRecord,
  Listing,
  Offer,
  User,
} from "@/shared/types";
import { cycleCropNamesLabel, currentCycle } from "@/shared/lib/cycles";
import { dealNetProfit, sumBy } from "@/shared/lib/finance";
import {
  compactPeso,
  dateLabel,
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
import { Select } from "@/shared/ui/input";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { BarChart, DonutChart, HorizontalBars } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  BarChart as BarChartIcon,
  Calendar,
  CheckCircle,
  Handshake,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "@/shared/ui/icons";

interface AnalyticsData {
  cycles: Cycle[];
  deals: Deal[];
  listings: Listing[];
  offers: Offer[];
  users: User[];
  documents: DocumentRecord[];
}

const emptyData: AnalyticsData = {
  cycles: [],
  deals: [],
  listings: [],
  offers: [],
  users: [],
  documents: [],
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

  const { data, loading, error, refetch } = useAsync<AnalyticsData>(async () => {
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
      const [cycleList, deals, listings, offers, users, documents] = await Promise.all([
        listCycles(),
        listDeals(),
        listListings(),
        listOffers(),
        listUsers(),
        listDocuments(),
      ]);
      const cycles = await Promise.all(cycleList.map((cycle) => getCycle(cycle.id)));
      return { cycles, deals, listings, offers, users, documents };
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={user.role === "admin" ? "Platform analytics" : "Farm analytics"}
        title={
          user.role === "admin"
            ? "Marketplace and financial health"
            : "Profit, puhunan, and break-even trends"
        }
        description={
          user.role === "admin"
            ? "Aggregate seller economics, buyer verification, and deal activity across CropDirect."
            : "Understand every cycle after puhunan and transport, not just headline revenue."
        }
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
            {user.role === "admin" ? (
              <LinkButton href="/admin/users" size="sm">
                <Users size={14} /> Manage users
              </LinkButton>
            ) : (
              <LinkButton href={breakEvenHref} size="sm">
                <TrendingUp size={14} /> Break-even planner
              </LinkButton>
            )}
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

      {user.role === "admin" ? <AdminOverview data={source} scope={scope} /> : null}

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

function AdminOverview({ data, scope }: { data: AnalyticsData; scope: CycleScope }) {
  const buyers = data.users.filter((user) => user.role === "buyer");
  const verifiedBuyers = buyers.filter(
    (user) => user.verification === "verified" || user.verification === "approved",
  );
  const pendingDocuments = data.documents.filter((document) => document.status !== "approved");
  const completed = scope.deals.filter((deal) => deal.status === "completed");

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Verified buyers"
        value={`${verifiedBuyers.length}/${buyers.length}`}
        hint="Marketplace trust"
        icon={<ShieldCheck size={17} />}
      />
      <StatCard
        label="Documents to review"
        value={String(pendingDocuments.length)}
        hint="Verification queue"
        icon={<Users size={17} />}
        tone="mango"
      />
      <StatCard
        label="Registered users"
        value={String(data.users.length)}
        hint="Managers and buyers"
        icon={<Users size={17} />}
        tone="violet"
      />
      <StatCard
        label="Completed deals"
        value={scope.isNone ? "—" : String(completed.length)}
        hint={
          scope.isNone
            ? "No cycle selected"
            : `${peso(sumBy(completed, (deal) => dealNetProfit(deal)))} net profit`
        }
        icon={<Handshake size={17} />}
        tone="blue"
      />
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