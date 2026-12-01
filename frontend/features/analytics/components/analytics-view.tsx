"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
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
import { buildCycleScope, type CycleScope } from "@/shared/lib/cycle-scope";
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
import {
  cyclePuhunan,
  cycleYield,
  dealCycle,
  dealGrossValue,
  dealNetProfit,
  dealTransport,
  groupSum,
  roi,
  sumBy,
  totalHarvested,
  totalRemaining,
} from "@/shared/lib/finance";
import {
  compactPeso,
  dateLabel,
  kg,
  num,
  percent,
  peso,
} from "@/shared/lib/format";
import { DEAL_STATUS_LABELS } from "@/shared/constants";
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

  const { data, loading, error, refetch } = useAsync<AnalyticsData>(async () => {
    if (!user) return emptyData;

    if (user.role === "manager") {
      const [cycles, deals, listings, offers] = await Promise.all([
        loadFullCycles(user.id),
        listDeals(),
        listListings(),
        listOffers(),
      ]);
      const ownListings = listings.filter(
        (listing) => listing.stock?.cycle?.farmer_id === user.id,
      );
      const listingIds = new Set(ownListings.map((listing) => listing.id));
      return {
        ...emptyData,
        cycles,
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
  }, [user?.id, user?.role]);

  const source = useMemo(() => data ?? emptyData, [data]);
  const [selection, setSelection] = useState<number | null>(null);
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
    setSelection(preferred.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleSignature]);

  const scope = useMemo(() => buildCycleScope(source, selection), [source, selection]);

  const performance = useMemo(() => {
    return scope.cycles
      .map((cycle) => {
        const result = cycle.results?.[0];
        const cycleDeals = scope.deals.filter(
          (deal) =>
            dealCycle(deal)?.id === cycle.id &&
            !["cancelled", "returned"].includes(deal.status ?? ""),
        );
        const localRevenue = (cycle.stocks ?? []).reduce(
          (total, stock) =>
            total +
            (stock.local_buys ?? []).reduce(
              (sum, buy) => sum + num(buy.quantity) * num(buy.price_per_kg),
              0,
            ),
          0,
        );
        const dealRevenue = sumBy(cycleDeals, (deal) => dealGrossValue(deal));
        const revenue = result ? num(result.total_revenue) : localRevenue + dealRevenue;
        const transport = result
          ? num(result.total_transport_cost)
          : sumBy(cycleDeals, (deal) => dealTransport(deal));
        const puhunan = cyclePuhunan(cycle);
        const net = result ? num(result.final_net_profit) : revenue - puhunan - transport;
        return {
          cycle,
          revenue,
          puhunan,
          transport,
          net,
          margin: revenue > 0 ? (net / revenue) * 100 : 0,
          returnOnInvestment: roi(net, puhunan),
          harvested: totalHarvested(cycle.stocks),
          remaining: totalRemaining(cycle.stocks),
          yieldKg: cycleYield(cycle),
          deals: cycleDeals.length,
        };
      })
      .sort((a, b) => (a.cycle.date_from ?? "").localeCompare(b.cycle.date_from ?? ""));
  }, [scope]);

  const totals = useMemo(() => {
    const revenue = sumBy(performance, (entry) => entry.revenue);
    const puhunan = sumBy(performance, (entry) => entry.puhunan);
    const transport = sumBy(performance, (entry) => entry.transport);
    const net = sumBy(performance, (entry) => entry.net);
    return {
      revenue,
      puhunan,
      transport,
      net,
      margin: revenue > 0 ? (net / revenue) * 100 : 0,
      returnOnInvestment: roi(net, puhunan),
    };
  }, [performance]);

  const expenseData = useMemo(() => {
    const expenses = scope.cycles.flatMap((cycle) => cycle.expenses ?? []);
    return groupSum(expenses, (expense) => expense.category ?? "Uncategorized", (expense) =>
      num(expense.amount),
    ).slice(0, 8);
  }, [scope]);

  const statusData = useMemo(() => {
    const groups = new Map<string, number>();
    for (const deal of scope.deals) {
      const label = DEAL_STATUS_LABELS[deal.status ?? "pending_downpayment"] ?? "Other";
      groups.set(label, (groups.get(label) ?? 0) + 1);
    }
    return [...groups.entries()].map(([label, value]) => ({ label, value }));
  }, [scope]);

  const monthlyData = useMemo(() => {
    const groups = new Map<string, number>();
    for (const deal of scope.deals) {
      const date = deal.delivery_date ?? "";
      if (!date) continue;
      const parsed = new Date(date);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = new Intl.DateTimeFormat("en-PH", { month: "short", year: "2-digit" }).format(parsed);
      groups.set(key, (groups.get(key) ?? 0) + dealGrossValue(deal));
    }
    return [...groups.entries()].map(([label, value]) => ({ label, value }));
  }, [scope]);

  if (!user) return null;

  if (user.role === "buyer") {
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
        title={user.role === "admin" ? "Marketplace and financial health" : "Profit, puhunan, and break-even trends"}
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
                  onChange={(event) => setSelection(Number(event.target.value))}
                  aria-label="Filter analytics by cycle"
                >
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
              <LinkButton href="/break-even" size="sm">
                <TrendingUp size={14} /> Break-even planner
              </LinkButton>
            )}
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
            <LinkButton href="/puhunan" size="sm">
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
                          {entry.cycle.crop?.crop_name ?? "Mango"} · #{entry.cycle.id}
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
  const verifiedBuyers = buyers.filter((user) => user.verification === "verified");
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

  useEffect(() => {
    let active = true;

    listProfitShares()
      .then((items) => {
        if (active) setShares(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason));
      });

    return () => {
      active = false;
    };
  }, []);

  const cycleShares = shares.filter((share) => share.cycle_id === cycle?.id);
  const net = cycle ? (netByCycle[cycle.id] ?? 0) : 0;
  const totalPercentage = cycleShares.reduce((sum, share) => sum + num(share.percentage), 0);

  async function handleInitialize() {
    if (!cycle) return;
    setBusy(true);
    setError(null);
    try {
      const created = await initializeProfitShares(cycle.id);
      setShares((current) => [
        ...current.filter((share) => share.cycle_id !== cycle.id),
        ...created,
      ]);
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

        {cycleShares.length === 0 ? (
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
                const amount = (net * num(share.percentage)) / 100;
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
