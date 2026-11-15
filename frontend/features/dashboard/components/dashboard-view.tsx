"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFarmerListings, loadFullCycles } from "@/shared/api/aggregate";
import {
  listDeals,
  listDocuments,
  listListings,
  listOffers,
  listUsers,
} from "@/shared/api/resources";
import type { Cycle, Deal, DocumentRecord, Listing, Offer, User } from "@/shared/types";
import {
  breakEvenPrice,
  cyclePuhunan,
  cycleYield,
  dealGrossValue,
  dealNetProfit,
  rankOffers,
  totalHarvested,
  totalRemaining,
} from "@/shared/lib/finance";
import {
  dateLabel,
  displayName,
  gradeLabel,
  kg,
  peso,
  titleCase,
} from "@/shared/lib/format";
import {
  DEAL_STATUS_LABELS,
  DEAL_STATUS_TONES,
  OFFER_STATUS_LABELS,
  OFFER_STATUS_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Progress } from "@/shared/ui/progress";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  BarChart,
  Calculator,
  Calendar,
  CheckCircle,
  Clock,
  Handshake,
  Leaf,
  Package,
  Percent,
  Plus,
  RefreshCw,
  ShieldCheck,
  Store,
  Users,
  Wallet,
} from "@/shared/ui/icons";

interface DashboardData {
  cycles: Cycle[];
  listings: Listing[];
  offers: Offer[];
  deals: Deal[];
  users: User[];
  documents: DocumentRecord[];
}

const emptyData: DashboardData = {
  cycles: [],
  listings: [],
  offers: [],
  deals: [],
  users: [],
  documents: [],
};

export function DashboardView() {
  const { user } = useAuth();

  const { data, loading, error, refetch } = useAsync<DashboardData>(async () => {
    if (!user) return emptyData;

    if (user.role === "manager") {
      const [cycles, listings, deals, offers] = await Promise.all([
        loadFullCycles(user.id),
        loadFarmerListings(user.id),
        listDeals(),
        listOffers(),
      ]);
      const listingIds = new Set(listings.map((listing) => listing.id));
      return {
        ...emptyData,
        cycles,
        listings,
        offers: offers.filter((offer) => listingIds.has(offer.listing_id)),
        deals: deals.filter((deal) => deal.offer && listingIds.has(deal.offer.listing_id)),
      };
    }

    if (user.role === "buyer") {
      const [offers, deals, listings] = await Promise.all([
        listOffers({ buyer_id: user.id }),
        listDeals(),
        listListings({ status: "available" }),
      ]);
      return {
        ...emptyData,
        offers,
        listings,
        deals: deals.filter((deal) => deal.offer?.buyer_id === user.id),
      };
    }

    const [users, documents, deals, listings] = await Promise.all([
      listUsers(),
      listDocuments(),
      listDeals(),
      listListings(),
    ]);
    return { ...emptyData, users, documents, deals, listings };
  }, [user?.id, user?.role]);

  if (!user) return null;

  if (loading && !data) {
    return <PageLoading label="Loading your dashboard…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={greeting()}
        title={`${user.first_name}, here is your farm today`}
        description={roleDescription(user.role)}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {user.role === "manager" ? (
              <LinkButton href="/puhunan" size="sm">
                <Plus size={14} /> Record expense
              </LinkButton>
            ) : user.role === "buyer" ? (
              <LinkButton href="/marketplace" size="sm">
                <Store size={14} /> Browse listings
              </LinkButton>
            ) : (
              <LinkButton href="/admin/verifications" size="sm">
                <ShieldCheck size={14} /> Review buyers
              </LinkButton>
            )}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load dashboard">
          {error}
        </Alert>
      ) : null}

      {data ? (
        user.role === "manager" ? (
          <FarmerDashboard data={data} />
        ) : user.role === "buyer" ? (
          <BuyerDashboard data={data} user={user} />
        ) : (
          <AdminDashboard data={data} />
        )
      ) : null}
    </div>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function roleDescription(role: User["role"]): string {
  if (role === "manager") {
    return "A live view of puhunan, harvest, offers, and deals across your mango cycles.";
  }
  if (role === "buyer") {
    return "Track your private offers, commitments, and verified marketplace opportunities.";
  }
  return "Monitor marketplace trust, verification queues, and seller discount approvals.";
}

/* -------------------------------------------------------------------------- */
/* Farmer                                                                     */
/* -------------------------------------------------------------------------- */

function FarmerDashboard({ data }: { data: DashboardData }) {
  const cycles = [...data.cycles].sort((a, b) =>
    (b.date_from ?? "").localeCompare(a.date_from ?? ""),
  );
  const totalPuhunan = cycles.reduce((total, cycle) => total + cyclePuhunan(cycle), 0);
  const totalYield = cycles.reduce((total, cycle) => total + cycleYield(cycle), 0);
  const avgBreakEven = breakEvenPrice(totalPuhunan, totalYield);
  const pendingOffers = data.offers.filter((offer) => offer.status === "pending");
  const ranked = rankOffers(pendingOffers);
  const activeDeals = data.deals.filter(
    (deal) => deal.status !== "cancelled" && deal.status !== "completed",
  );
  const projectedProfit = activeDeals.reduce((total, deal) => total + dealNetProfit(deal), 0);
  const harvested = cycles.reduce((total, cycle) => total + totalHarvested(cycle.stocks), 0);
  const remaining = cycles.reduce((total, cycle) => total + totalRemaining(cycle.stocks), 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total puhunan"
          value={peso(totalPuhunan)}
          hint={`${cycles.length} production cycle${cycles.length === 1 ? "" : "s"}`}
          icon={<Wallet size={17} />}
        />
        <StatCard
          label="Break-even price"
          value={`${peso(avgBreakEven)} / kg`}
          hint={`${kg(totalYield)} projected or harvested`}
          icon={<Calculator size={17} />}
          tone="mango"
        />
        <StatCard
          label="Open offers"
          value={String(pendingOffers.length)}
          hint={`${ranked.filter((entry) => !entry.belowBreakEven).length} at or above break-even`}
          icon={<Handshake size={17} />}
          tone="blue"
        />
        <StatCard
          label="Projected true net profit"
          value={peso(projectedProfit)}
          hint={`${activeDeals.length} active deal${activeDeals.length === 1 ? "" : "s"}`}
          icon={<BarChart size={17} />}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Production cycles</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                Puhunan, yield, and break-even per cycle.
              </p>
            </div>
            <LinkButton href="/puhunan" variant="outline" size="sm">
              Manage <ArrowRight size={13} />
            </LinkButton>
          </CardHeader>
          <CardContent className="space-y-3">
            {cycles.length === 0 ? (
              <EmptyState
                icon={<Leaf size={22} />}
                title="No production cycle yet"
                description="Create your first mango cycle and start recording expenses to see your break-even price."
                action={
                  <LinkButton href="/puhunan" size="sm">
                    <Plus size={14} /> Create cycle
                  </LinkButton>
                }
              />
            ) : (
              cycles.slice(0, 4).map((cycle) => {
                const puhunan = cyclePuhunan(cycle);
                const yieldKg = cycleYield(cycle);
                const breakEven = breakEvenPrice(puhunan, yieldKg);
                const cycleHarvested = totalHarvested(cycle.stocks);
                const cycleRemaining = totalRemaining(cycle.stocks);
                const soldRatio =
                  cycleHarvested > 0
                    ? ((cycleHarvested - cycleRemaining) / cycleHarvested) * 100
                    : 0;

                return (
                  <div
                    key={cycle.id}
                    className="rounded-xl border border-stone-200 bg-stone-50/50 p-4 transition hover:border-brand-200 hover:bg-white"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">
                          {cycle.crop?.crop_name ?? "Mango cycle"}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                          <Calendar size={12} />
                          {dateLabel(cycle.date_from)} – {dateLabel(cycle.date_to)}
                        </p>
                      </div>
                      <Badge tone={cycle.status === "active" ? "emerald" : "stone"} dot>
                        {titleCase(cycle.status ?? "active")}
                      </Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-stone-400">Puhunan</p>
                        <p className="mt-0.5 font-semibold text-stone-900">{peso(puhunan)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-stone-400">Yield</p>
                        <p className="mt-0.5 font-semibold text-stone-900">{kg(yieldKg)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-stone-400">
                          Break-even
                        </p>
                        <p className="mt-0.5 font-semibold text-brand-700">
                          {peso(breakEven)}/kg
                        </p>
                      </div>
                    </div>

                    <Progress
                      className="mt-3"
                      value={soldRatio}
                      tone="brand"
                      label={`${kg(cycleHarvested - cycleRemaining)} moved · ${kg(cycleRemaining)} remaining`}
                      showValue
                    />

                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[11px] text-stone-500">
                        {cycle.tree_count ? `${cycle.tree_count} trees` : "Tree count not set"}
                      </span>
                      <Link
                        href="/harvest"
                        className="text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                      >
                        Open harvest →
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Offers to review</CardTitle>
              <Link href="/offers" className="text-xs font-semibold text-brand-700">
                View all
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {ranked.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                  <p className="text-xs font-medium text-stone-600">No pending offers</p>
                  <p className="mt-1 text-[11px] text-stone-400">
                    Publish a listing from your harvest to receive private bids.
                  </p>
                </div>
              ) : (
                ranked.slice(0, 3).map((entry) => (
                  <div
                    key={entry.offer.id}
                    className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-[11px] font-bold text-white">
                      {entry.rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-stone-800">
                        {displayName(entry.offer.buyer)}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {peso(entry.offer.offered_price_per_kg)}/kg · {kg(entry.quantity)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-stone-900">
                        {peso(entry.trueNetProfit)}
                      </p>
                      <p className="text-[10px] text-stone-400">true net</p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {[
                { href: "/puhunan", label: "Add expense", icon: Wallet },
                { href: "/harvest", label: "Log harvest", icon: Package },
                { href: "/break-even", label: "Set price", icon: Calculator },
                { href: "/analytics", label: "Analytics", icon: BarChart },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="flex flex-col gap-2 rounded-xl border border-stone-200 p-3 text-xs font-semibold text-stone-700 transition hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-800"
                  >
                    <Icon size={17} className="text-brand-700" />
                    {action.label}
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Active deals</CardTitle>
            <Link href="/deals" className="text-xs font-semibold text-brand-700">
              View all
            </Link>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-3">
            {activeDeals.length === 0 ? (
              <div className="px-5 pb-5 sm:px-6">
                <EmptyState
                  icon={<Handshake size={22} />}
                  title="No active deals"
                  description="Accept an offer from the offers page to start a locked-in deal."
                />
              </div>
            ) : (
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Buyer</TH>
                    <TH>Price</TH>
                    <TH>Gross value</TH>
                    <TH>Status</TH>
                    <TH>Delivery</TH>
                  </TR>
                </THead>
                <TBody>
                  {activeDeals.slice(0, 5).map((deal) => (
                    <TR key={deal.id}>
                      <TD>
                        <Link
                          href={`/deals/${deal.id}`}
                          className="font-semibold text-stone-900 hover:text-brand-700"
                        >
                          {displayName(deal.offer?.buyer)}
                        </Link>
                      </TD>
                      <TD>{peso(deal.agreed_price_per_kg ?? deal.offer?.offered_price_per_kg)}/kg</TD>
                      <TD className="font-semibold text-stone-900">{peso(dealGrossValue(deal))}</TD>
                      <TD>
                        <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                          {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                        </Badge>
                      </TD>
                      <TD>{dateLabel(deal.delivery_date)}</TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inventory snapshot</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs text-stone-500">Harvested</p>
                  <p className="text-2xl font-semibold tracking-tight text-stone-900">
                    {kg(harvested)}
                  </p>
                </div>
                <Badge tone="amber">{kg(remaining)} remaining</Badge>
              </div>
              <Progress
                value={harvested > 0 ? ((harvested - remaining) / harvested) * 100 : 0}
                tone="brand"
                label="Share already moved"
                showValue
              />
              <div className="space-y-2 border-t border-stone-100 pt-3">
                {data.listings.slice(0, 3).map((listing) => (
                  <div key={listing.id} className="flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-stone-700">
                        {gradeLabel(listing.stock?.quality_grade)}
                      </p>
                      <p className="text-[11px] text-stone-400">{kg(listing.quantity_kg)} listed</p>
                    </div>
                    <span className="shrink-0 font-semibold text-stone-900">
                      {peso(listing.asking_price_per_kg)}/kg
                    </span>
                  </div>
                ))}
                {data.listings.length === 0 ? (
                  <p className="text-xs text-stone-400">No active listings yet.</p>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Buyer                                                                      */
/* -------------------------------------------------------------------------- */

function BuyerDashboard({ data, user }: { data: DashboardData; user: User }) {
  const offers = [...data.offers].sort((a, b) => b.id - a.id);
  const openOffers = offers.filter((offer) => offer.status === "pending");
  const acceptedOffers = offers.filter((offer) => offer.status === "accepted");
  const activeDeals = data.deals.filter(
    (deal) => deal.status !== "cancelled" && deal.status !== "completed",
  );
  const committed = activeDeals.reduce((total, deal) => total + dealGrossValue(deal), 0);
  const verification = user.verification ?? "unverified";
  const recommended = data.listings.slice(0, 4);

  return (
    <div className="space-y-6">
      {verification !== "verified" ? (
        <Alert
          tone={verification === "rejected" ? "error" : "warning"}
          title={`Buyer verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}
          action={
            <LinkButton href="/profile" size="sm" variant="outline">
              Manage documents
            </LinkButton>
          }
        >
          {verification === "rejected"
            ? "Your documents were rejected. Update them from your profile and ask an admin to re-review."
            : "An admin is reviewing your documents. You can browse listings now; submitting offers may be limited until verified."}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open offers"
          value={String(openOffers.length)}
          hint={`${offers.length} total offers submitted`}
          icon={<Handshake size={17} />}
        />
        <StatCard
          label="Accepted offers"
          value={String(acceptedOffers.length)}
          hint="Ready to become deals"
          icon={<CheckCircle size={17} />}
          tone="mango"
        />
        <StatCard
          label="Active deals"
          value={String(activeDeals.length)}
          hint="In progress or awaiting payment"
          icon={<ShieldCheck size={17} />}
          tone="blue"
        />
        <StatCard
          label="Committed value"
          value={peso(committed)}
          hint="Gross value of active deals"
          icon={<BarChart size={17} />}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recommended lots</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                Available listings from verified farmers.
              </p>
            </div>
            <LinkButton href="/marketplace" variant="outline" size="sm">
              Marketplace <ArrowRight size={13} />
            </LinkButton>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {recommended.length === 0 ? (
              <div className="sm:col-span-2">
                <EmptyState
                  icon={<Store size={22} />}
                  title="No listings available"
                  description="New mango lots will appear here as soon as farmers publish them."
                />
              </div>
            ) : (
              recommended.map((listing) => (
                <Link
                  key={listing.id}
                  href={`/marketplace/${listing.id}`}
                  className="rounded-xl border border-stone-200 p-4 transition hover:border-brand-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Badge tone="emerald">{gradeLabel(listing.stock?.quality_grade)}</Badge>
                    <span className="text-xs font-semibold text-stone-900">
                      {peso(listing.asking_price_per_kg)}/kg
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-stone-900">
                    {listing.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">{kg(listing.quantity_kg)} available</p>
                  <p className="mt-2 text-[11px] text-stone-400">
                    {listing.stock?.cycle?.farmer
                      ? `Farmer: ${displayName(listing.stock.cycle.farmer)}`
                      : "Farmer details on listing"}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Offer activity</CardTitle>
            <Link href="/offers" className="text-xs font-semibold text-brand-700">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {offers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                <p className="text-xs font-medium text-stone-600">No offers yet</p>
                <p className="mt-1 text-[11px] text-stone-400">
                  Find a lot in the marketplace and submit your first private offer.
                </p>
              </div>
            ) : (
              offers.slice(0, 5).map((offer) => (
                <div
                  key={offer.id}
                  className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-stone-800">
                      {offer.listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"} ·{" "}
                      {gradeLabel(offer.listing?.stock?.quality_grade)}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {peso(offer.offered_price_per_kg)}/kg · {kg(offer.listing?.quantity_kg)}
                    </p>
                  </div>
                  <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"}>
                    {OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>My deals</CardTitle>
          <Link href="/deals" className="text-xs font-semibold text-brand-700">
            Manage deals
          </Link>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {data.deals.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Handshake size={22} />}
                title="No deals yet"
                description="Once a seller accepts your offer, the deal and downpayment steps will appear here."
              />
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Listing</TH>
                  <TH>Agreed price</TH>
                  <TH>Gross value</TH>
                  <TH>Status</TH>
                  <TH>Delivery</TH>
                </TR>
              </THead>
              <TBody>
                {data.deals.slice(0, 6).map((deal) => (
                  <TR key={deal.id}>
                    <TD>
                      <Link
                        href={`/deals/${deal.id}`}
                        className="font-semibold text-stone-900 hover:text-brand-700"
                      >
                        {deal.offer?.listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                      </Link>
                    </TD>
                    <TD>{peso(deal.agreed_price_per_kg ?? deal.offer?.offered_price_per_kg)}/kg</TD>
                    <TD className="font-semibold text-stone-900">{peso(dealGrossValue(deal))}</TD>
                    <TD>
                      <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                        {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                      </Badge>
                    </TD>
                    <TD>{dateLabel(deal.delivery_date)}</TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                      */
/* -------------------------------------------------------------------------- */

function AdminDashboard({ data }: { data: DashboardData }) {
  const buyers = data.users.filter((user) => user.role === "buyer");
  const pendingBuyers = buyers.filter((user) => user.verification === "pending");
  const pendingDocs = data.documents.filter((doc) => doc.status === "pending");
  const pendingDiscounts = data.deals.filter((deal) => deal.status === "discount_pending");
  const activeListings = data.listings.filter((listing) => listing.status === "available");
  const openDeals = data.deals.filter(
    (deal) => deal.status !== "cancelled" && deal.status !== "completed",
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Registered users"
          value={String(data.users.length)}
          hint={`${buyers.length} buyers · ${data.users.filter((u) => u.role === "manager").length} farmers`}
          icon={<Users size={17} />}
        />
        <StatCard
          label="Buyers awaiting verification"
          value={String(pendingBuyers.length)}
          hint={`${pendingDocs.length} pending document${pendingDocs.length === 1 ? "" : "s"}`}
          icon={<ShieldCheck size={17} />}
          tone="mango"
        />
        <StatCard
          label="Discount approvals"
          value={String(pendingDiscounts.length)}
          hint="Seller price changes awaiting review"
          icon={<Percent size={17} />}
          tone="violet"
        />
        <StatCard
          label="Marketplace activity"
          value={String(activeListings.length)}
          hint={`${openDeals.length} open deal${openDeals.length === 1 ? "" : "s"}`}
          icon={<Store size={17} />}
          tone="blue"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            href: "/admin/verifications",
            title: "Review buyer documents",
            description: "Approve or reject submitted buyer verification.",
            count: pendingBuyers.length,
            icon: ShieldCheck,
            tone: "amber" as const,
          },
          {
            href: "/admin/discounts",
            title: "Approve discounts",
            description: "Validate seller-chosen price reductions on deals.",
            count: pendingDiscounts.length,
            icon: Percent,
            tone: "violet" as const,
          },
          {
            href: "/admin/users",
            title: "Manage users",
            description: "Inspect accounts, roles, and verification status.",
            count: data.users.length,
            icon: Users,
            tone: "blue" as const,
          },
        ].map((task) => {
          const Icon = task.icon;
          return (
            <Link
              key={task.href}
              href={task.href}
              className="group rounded-2xl border border-stone-200 bg-white p-5 transition hover:border-brand-300 hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-600 transition group-hover:bg-brand-50 group-hover:text-brand-700">
                  <Icon size={19} />
                </span>
                <Badge tone={task.tone}>{task.count}</Badge>
              </div>
              <p className="mt-3 text-sm font-semibold text-stone-900">{task.title}</p>
              <p className="mt-1 text-xs leading-5 text-stone-500">{task.description}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Recent deals</CardTitle>
            <Link href="/deals" className="text-xs font-semibold text-brand-700">
              View all
            </Link>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-3">
            {data.deals.length === 0 ? (
              <div className="px-5 pb-5 sm:px-6">
                <EmptyState icon={<Handshake size={22} />} title="No deals recorded yet" />
              </div>
            ) : (
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Buyer</TH>
                    <TH>Gross</TH>
                    <TH>Status</TH>
                    <TH>Delivery</TH>
                  </TR>
                </THead>
                <TBody>
                  {[...data.deals]
                    .sort((a, b) => b.id - a.id)
                    .slice(0, 6)
                    .map((deal) => (
                      <TR key={deal.id}>
                        <TD>
                          <Link
                            href={`/deals/${deal.id}`}
                            className="font-semibold text-stone-900 hover:text-brand-700"
                          >
                            {displayName(deal.offer?.buyer)}
                          </Link>
                        </TD>
                        <TD>{peso(dealGrossValue(deal))}</TD>
                        <TD>
                          <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                            {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                          </Badge>
                        </TD>
                        <TD>{dateLabel(deal.delivery_date)}</TD>
                      </TR>
                    ))}
                </TBody>
              </TableWrap>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verification queue</CardTitle>
            <Link href="/admin/verifications" className="text-xs font-semibold text-brand-700">
              Open queue
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {buyers.length === 0 ? (
              <p className="text-xs text-stone-400">No buyer accounts yet.</p>
            ) : (
              buyers.slice(0, 5).map((buyer) => {
                const verification = buyer.verification ?? "unverified";
                return (
                  <div
                    key={buyer.id}
                    className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                      {buyer.first_name[0]}
                      {buyer.last_name[0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-stone-800">
                        {displayName(buyer)}
                      </p>
                      <p className="truncate text-[11px] text-stone-400">{buyer.email}</p>
                    </div>
                    <Badge tone={VERIFICATION_TONES[verification] ?? "stone"}>
                      {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                    </Badge>
                  </div>
                );
              })
            )}
            {pendingDocs.length > 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-[11px] font-medium text-amber-800">
                <Clock size={14} /> {pendingDocs.length} document
                {pendingDocs.length === 1 ? "" : "s"} waiting for review
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
