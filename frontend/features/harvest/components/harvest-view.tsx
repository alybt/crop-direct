"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles, loadManagerListings } from "@/shared/api/aggregate";
import {
  createListing,
  createLocalBuy,
  createStock,
  listCrops,
  updateStock,
} from "@/shared/api/resources";
import { api, getErrorMessage } from "@/shared/api/client";
import type { Crop, Cycle, Listing, Stock } from "@/shared/types";
import { GRADES } from "@/shared/constants";
import { canCancelListing, listingGradeLabel, listingStockQuantity } from "@/shared/lib/listings";
import {
  cropName,
  currentCycle,
  cycleOptionLabel,
  groupCyclesByCrop,
} from "@/shared/lib/cycles";
import {
  ALL_CROPS,
  CropScopeSelect,
  cyclesForCrop,
  type CropSelection,
} from "@/shared/ui/crop-scope-select";
import {
  breakEvenPrice,
  cyclePuhunan,
  cycleYield,
  puhunanPerKg,
  totalHarvested,
  totalRemaining,
} from "@/shared/lib/finance";
import {
  dateLabel,
  gradeLabel,
  gradeTone,
  kg,
  num,
  peso,
  round,
} from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Checkbox } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { DonutChart } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  Calendar,
  Handshake,
  Leaf,
  Package,
  Plus,
  Store,
  Tag,
  Truck,
  X,
} from "@/shared/ui/icons";
import { CancelListingModal } from "@/shared/ui/cancel-listing-modal";

interface ListingSource {
  stock: Stock;
  cycle: Cycle;
}

export function HarvestView() {
  const router = useRouter();
  const { user, canSell } = useAuth();
  const branchId = useBranchWorkspace();
  const { toast } = useToast();

  const { data: cycles, loading, error, refetch } = useAsync<Cycle[]>(
    () => (user ? loadFullCycles(user.id, branchId) : Promise.resolve([])),
    [user?.id, branchId],
  );
  const { data: crops } = useAsync<Crop[]>(() => listCrops(), []);
  const { data: managerListings, refetch: refetchListings } = useAsync<Listing[]>(
    () => (user ? loadManagerListings(user.id, branchId) : Promise.resolve([])),
    [user?.id, branchId],
  );

  function refreshAll() {
    refetch();
    refetchListings();
  }

  const [cropId, setCropId] = useState<CropSelection>(ALL_CROPS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [stockOpen, setStockOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [forecastDate, setForecastDate] = useState("");
  const [forecastQuantity, setForecastQuantity] = useState("");
  const [forecastBusy, setForecastBusy] = useState(false);
  const [forecastError, setForecastError] = useState("");
  const [listingStock, setListingStock] = useState<Stock | null>(null);
  const [localBuyStock, setLocalBuyStock] = useState<Stock | null>(null);
  const [adjustStock, setAdjustStock] = useState<Stock | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ listing: Listing; stock: Stock } | null>(
    null,
  );

  const cropCycles = useMemo(
    () => cyclesForCrop(cycles ?? [], cropId),
    [cycles, cropId],
  );
  const cycleSignature = cropCycles.map((cycle) => cycle.id).sort().join(",");

  useEffect(() => {
    if (cropCycles.length === 0) {
      setSelectedId(null);
      return;
    }
    const preferred = currentCycle(cropCycles) ?? cropCycles[0];
    setSelectedId(preferred.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleSignature]);

  const cycle = useMemo(
    () => cropCycles.find((item) => item.id === selectedId) ?? null,
    [cropCycles, selectedId],
  );
  const stocks = useMemo(() => cycle?.stocks ?? [], [cycle]);
  const listingSources = useMemo(
    () =>
      cropCycles.flatMap((sourceCycle) =>
        (sourceCycle.stocks ?? [])
          .filter((stock) => num(stock.quantity_remaining_kg) > 0)
          .map((stock) => ({ stock, cycle: sourceCycle })),
      ),
    [cropCycles],
  );
  const listableStock = listingSources[0]?.stock ?? null;
  const cycleStockIds = useMemo(() => new Set(stocks.map((stock) => stock.id)), [stocks]);
  const cycleListings = useMemo(
    () =>
      (managerListings ?? []).filter((listing) =>
        listing.components?.some((component) => cycleStockIds.has(component.stock_id)) ||
        (listing.stock_id !== null && cycleStockIds.has(listing.stock_id)),
      ),
    [managerListings, cycleStockIds],
  );
  const cycleForecasts = useMemo(
    () =>
      cycle
        ? (managerListings ?? []).filter(
            (listing) =>
              listing.forecast_cycle_id === cycle.id &&
              (listing.status ?? "available") === "available",
          )
        : [],
    [managerListings, cycle],
  );

  const harvested = totalHarvested(stocks);
  const remaining = totalRemaining(stocks);
  const listed = cycleListings.reduce((total, listing) => {
    if (!["available", "active", "paused"].includes((listing.status ?? "available").toLowerCase())) {
      return total;
    }
    return (
      total +
      (listing.components?.length
        ? listing.components
            .filter((component) => cycleStockIds.has(component.stock_id))
            .reduce((sum, component) => sum + num(component.quantity_kg), 0)
        : num(listing.quantity_kg))
    );
  }, 0);
  const localSold = stocks.reduce(
    (total, stock) =>
      total + (stock.local_buys ?? []).reduce((sum, buy) => sum + num(buy.quantity), 0),
    0,
  );
  const breakEven = cycle ? breakEvenPrice(cyclePuhunan(cycle), cycleYield(cycle)) : 0;

  const gradeData = useMemo(() => {
    const map = new Map<string, number>();
    for (const stock of stocks) {
      const key = gradeLabel(stock.quality_grade);
      map.set(key, (map.get(key) ?? 0) + num(stock.quantity_harvested_kg));
    }
    return [...map.entries()].map(([label, value]) => ({ label, value }));
  }, [stocks]);

  if (loading && !cycles) {
    return <PageLoading label="Loading harvest records…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Harvest & inventory"
        title="Harvest by crop"
        description={
          canSell
            ? "Record harvested kilos per grade for each crop cycle, keep remaining stock accurate, and publish marketplace listings without overselling."
            : "Record harvested kilos per grade and maintain accurate inventory. Selling and listing actions unlock once the Business Owner grants selling permission."
        }
        actions={
          <>
            {!canSell ? (
              <Badge tone="amber" dot>
                Inventory-only mode
              </Badge>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStockOpen(true)}
              disabled={!cycle}
            >
              <Plus size={14} /> Add harvest
            </Button>
            {canSell ? (
              <>
                <Button
                  size="sm"
                  onClick={() => setListingStock(listableStock)}
                  disabled={!listableStock}
                >
                  <Store size={14} /> Create listing
                </Button>
                {cycle?.branch_id && !(cycle.stocks?.length) && cycleForecasts.length === 0 ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setForecastDate("");
                      setForecastQuantity("");
                      setForecastError("");
                      setForecastOpen(true);
                    }}
                  >
                    List upcoming harvest
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      {!canSell ? (
        <Alert tone="info" title="Manage inventory only">
          Your branch assignment is currently set to inventory-only mode. You can record actual
          harvest quantities by grade and adjust remaining stock, while creating marketplace
          listings, publishing upcoming harvest forecasts, and recording sales are reserved for
          authorized sellers.
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" title="Could not load harvest">
          {error}
        </Alert>
      ) : null}

      {cycles && cycles.length === 0 ? (
        <EmptyState
          icon={<Package size={22} />}
          title="No production cycle yet"
          description="Create a cycle in the Puhunan tracker before recording harvest."
        />
      ) : null}

      {cropCycles.length === 0 && (cycles?.length ?? 0) > 0 ? (
        <EmptyState
          icon={<Leaf size={22} />}
          title="No cycle for this crop"
          description="Create a cycle for this crop in Puhunan, or choose another crop workspace."
        />
      ) : null}

      {cycle ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid w-full gap-4 sm:grid-cols-2 lg:max-w-2xl">
                <CropScopeSelect
                  crops={crops ?? []}
                  cycles={cycles ?? []}
                  value={cropId}
                  onChange={setCropId}
                />
                <Field label="Cycle in view">
                  <Select
                    value={selectedId ?? ""}
                    onChange={(event) => setSelectedId(Number(event.target.value))}
                  >
                    {groupCyclesByCrop(cropCycles).map((group) => (
                      <optgroup key={group.id} label={group.name}>
                        {group.cycles.map((item) => (
                          <option key={item.id} value={item.id}>
                            {cycleOptionLabel(item)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone="emerald">
                  <Leaf size={12} /> {cropName(cycle)}
                </Badge>
                <Badge tone="stone">
                  <Calendar size={12} /> {dateLabel(cycle.date_to)}
                </Badge>
                <Badge tone="emerald">{kg(remaining)} available</Badge>
                <Badge tone="mango">Break-even {peso(breakEven)}/kg</Badge>
              </div>
            </CardContent>
          </Card>

          {cycleForecasts.length > 0 ? (
            <Alert tone="info" title="Upcoming harvest forecast active">
              {cycleForecasts.map((forecast) => (
                <div
                  key={forecast.id}
                  className="mt-1 flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    Estimated {kg(forecast.quantity_kg)} · Expected{" "}
                    {dateLabel(forecast.expected_harvest_on)}. Buyers can express interest only
                    until actual harvest is recorded.
                  </span>
                  <Link
                    href={`/marketplace/${forecast.id}`}
                    className="font-semibold text-brand-700 underline"
                  >
                    Open forecast
                  </Link>
                </div>
              ))}
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total harvested"
              value={kg(harvested)}
              hint={`${stocks.length} grade lot${stocks.length === 1 ? "" : "s"}`}
              icon={<Package size={17} />}
            />
            <StatCard
              label="Remaining / unlisted"
              value={kg(remaining)}
              hint={canSell ? "Available to list or sell locally" : "Held in branch inventory"}
              icon={<Leaf size={17} />}
              tone="mango"
            />
            <StatCard
              label="Reserved in listings"
              value={kg(listed)}
              hint="Held by live or paused marketplace lots"
              icon={<Store size={17} />}
              tone="blue"
            />
            <StatCard
              label="Local sales"
              value={kg(localSold)}
              hint="Recorded outside the marketplace"
              icon={<Handshake size={17} />}
              tone="violet"
            />
          </div>

          {stocks.length === 0 ? (
            <EmptyState
              icon={<Package size={22} />}
              title="No harvest recorded for this cycle"
              description="Add the kilos you harvested per grade. Good, LO, and Disregard are tracked separately."
              action={
                <Button onClick={() => setStockOpen(true)}>
                  <Plus size={15} /> Add harvest
                </Button>
              }
            />
          ) : (
            <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
              <div className="space-y-4">
                {stocks.map((stock) => {
                  const stockListings = (managerListings ?? []).filter(
                    (listing) =>
                      listing.components?.some((component) => component.stock_id === stock.id) ||
                      listing.stock_id === stock.id,
                  );
                  const stockLocal = stock.local_buys ?? [];
                  const stockListed = stockListings.reduce(
                    (total, listing) => total + listingStockQuantity(listing, stock.id),
                    0,
                  );
                  const stockLocalSold = stockLocal.reduce(
                    (total, buy) => total + num(buy.quantity),
                    0,
                  );
                  const stockHarvested = num(stock.quantity_harvested_kg);
                  const stockRemaining = num(stock.quantity_remaining_kg);
                  const soldRatio =
                    stockHarvested > 0
                      ? ((stockHarvested - stockRemaining) / stockHarvested) * 100
                      : 0;

                  return (
                    <Card key={stock.id}>
                      <CardContent className="space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <Badge tone={gradeTone(stock.quality_grade)}>
                                {gradeLabel(stock.quality_grade)}
                              </Badge>
                              <span className="text-xs text-stone-400">Lot #{stock.id}</span>
                            </div>
                            <p className="mt-2 text-2xl font-semibold tracking-tight text-stone-900">
                              {kg(stockRemaining)}{" "}
                              <span className="text-sm font-medium text-stone-400">remaining</span>
                            </p>
                            <p className="text-xs text-stone-500">
                              {kg(stockHarvested)} harvested · {kg(stockListed)} listed ·{" "}
                              {kg(stockLocalSold)} local sales
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setAdjustStock(stock)}
                            >
                              Adjust
                            </Button>
                            {canSell ? (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setLocalBuyStock(stock)}
                                  disabled={stockRemaining <= 0}
                                >
                                  Local sale
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => setListingStock(stock)}
                                  disabled={stockRemaining <= 0}
                                >
                                  <Store size={13} /> List
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px]">
                            <span className="font-medium text-stone-500">Moved / committed</span>
                            <span className="font-semibold text-stone-700">
                              {Math.round(soldRatio)}%
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className="h-full rounded-full bg-brand-600"
                              style={{ width: `${Math.min(100, Math.max(0, soldRatio))}%` }}
                            />
                          </div>
                        </div>

                        {stockListings.length > 0 ? (
                          <div className="rounded-xl border border-stone-200">
                            <p className="border-b border-stone-100 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                              Listings
                            </p>
                            <div className="divide-y divide-stone-100">
                              {stockListings.map((listing) => (
                                <div
                                  key={listing.id}
                                  className="flex items-center gap-2 px-3 py-2.5 transition hover:bg-brand-50/60"
                                >
                                  <Link
                                    href={`/marketplace/${listing.id}`}
                                    className="group flex min-w-0 flex-1 items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-stone-800 group-hover:text-brand-800">
                                        {kg(listingStockQuantity(listing, stock.id))} at{" "}
                                        {peso(listing.asking_price_per_kg)}/kg
                                      </p>
                                      <p className="flex items-center gap-1 text-[11px] text-stone-400">
                                        {listing.is_transportation_avail ? (
                                          <>
                                            <Truck size={11} /> Transport available
                                          </>
                                        ) : (
                                          "Buyer arranges transport"
                                        )}
                                      </p>
                                    </div>
                                    <Badge
                                      tone={canCancelListing(listing) ? "emerald" : "stone"}
                                      dot
                                    >
                                      {listing.status ?? "available"}
                                    </Badge>
                                  </Link>
                                  {canSell && canCancelListing(listing) ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="shrink-0 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                                      aria-label={`Cancel listing ${listing.id}`}
                                      onClick={() => setCancelTarget({ listing, stock })}
                                    >
                                      <X size={13} /> Cancel
                                    </Button>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {stockLocal.length > 0 ? (
                          <div className="rounded-xl bg-stone-50 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                              Local sales
                            </p>
                            <div className="mt-2 space-y-1.5">
                              {stockLocal.map((buy) => (
                                <div key={buy.id} className="flex justify-between text-xs">
                                  <span className="text-stone-500">
                                    {kg(buy.quantity)} at {peso(buy.price_per_kg)}/kg
                                  </span>
                                  <span className="font-semibold text-stone-800">
                                    {peso(num(buy.quantity) * num(buy.price_per_kg))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Harvest mix</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DonutChart
                      data={gradeData}
                      centerLabel="harvested"
                      centerValue={kg(harvested, 0)}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Inventory rules</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs leading-5 text-stone-600">
                    <p className="flex gap-2">
                      <Tag size={14} className="mt-0.5 shrink-0 text-brand-700" />
                      Remaining stock drops when an authorized seller publishes a listing or records
                      a local sale.
                    </p>
                    <p className="flex gap-2">
                      <Store size={14} className="mt-0.5 shrink-0 text-brand-700" />
                      Unawarded kilos from a partial-quantity deal return to remaining stock for
                      manual relisting.
                    </p>
                    <p className="flex gap-2">
                      <Handshake size={14} className="mt-0.5 shrink-0 text-brand-700" />
                      Local sales are recorded for profit tracking and do not create buyer deals.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Listings in this crop cycle</CardTitle>
            </CardHeader>
            <CardContent className="px-0 pb-0 pt-3">
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Grade</TH>
                    <TH>Quantity</TH>
                    <TH>Asking price</TH>
                    <TH>Transport</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Details</TH>
                  </TR>
                </THead>
                <TBody>
                  {cycleListings.map((listing) => {
                    const stock =
                      stocks.find((item) => item.id === listing.stock_id) ??
                      stocks.find((item) =>
                        listing.components?.some((component) => component.stock_id === item.id),
                      );
                    if (!stock) return null;
                    return (
                      <TR
                        key={listing.id}
                        role="link"
                        tabIndex={0}
                        aria-label={`View listing ${listing.id} details`}
                        className="cursor-pointer"
                        onClick={() => router.push(`/marketplace/${listing.id}`)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            router.push(`/marketplace/${listing.id}`);
                          }
                        }}
                      >
                        <TD>
                          <Badge tone={gradeTone(listingGradeLabel(listing))}>
                            {listingGradeLabel(listing)}
                          </Badge>
                        </TD>
                        <TD>
                          {kg(
                            listing.components?.length
                              ? listing.components
                                  .filter((component) => cycleStockIds.has(component.stock_id))
                                  .reduce((sum, component) => sum + num(component.quantity_kg), 0)
                              : num(listing.quantity_kg),
                          )}
                        </TD>
                        <TD className="font-semibold text-stone-900">
                          {peso(listing.asking_price_per_kg)}/kg
                        </TD>
                        <TD>{listing.is_transportation_avail ? "Available" : "Buyer arranges"}</TD>
                        <TD>
                          <Badge tone={canCancelListing(listing) ? "emerald" : "stone"}>
                            {listing.status ?? "available"}
                          </Badge>
                        </TD>
                        <TD className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                              View <ArrowRight size={13} />
                            </span>
                            {canSell && canCancelListing(listing) ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="shrink-0 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                                aria-label={`Cancel listing ${listing.id}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setCancelTarget({ listing, stock });
                                }}
                                onKeyDown={(event) => event.stopPropagation()}
                              >
                                <X size={13} /> Cancel
                              </Button>
                            ) : null}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
              {cycleListings.length === 0 ? (
                <p className="px-5 pb-5 text-xs text-stone-400">
                  {canSell
                    ? 'No listings yet. Use "List" on a grade lot to publish it.'
                    : "No marketplace listings have been created for this cycle."}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}

      <HarvestModal
        open={stockOpen}
        onClose={() => setStockOpen(false)}
        cycle={cycle}
        onSaved={() => {
          setStockOpen(false);
          toast({ title: "Harvest recorded", variant: "success" });
          refreshAll();
        }}
      />

      {canSell ? (
        <>
          <Modal
            open={forecastOpen}
            title="List upcoming harvest"
            onClose={() => setForecastOpen(false)}
            footer={
              <Button type="submit" form="harvest-forecast" loading={forecastBusy}>
                Publish forecast
              </Button>
            }
          >
            {forecastError ? <Alert tone="error">{forecastError}</Alert> : null}
            <form
              id="harvest-forecast"
              className="space-y-3"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!cycle || forecastBusy) return;
                setForecastBusy(true);
                setForecastError("");
                try {
                  await api.post("/api/harvest-forecasts", {
                    cycle_id: cycle.id,
                    expected_harvest_on: forecastDate,
                    quantity_kg: Number(forecastQuantity),
                  });
                  setForecastOpen(false);
                  toast({ title: "Harvest forecast published", variant: "success" });
                  refreshAll();
                } catch (failure) {
                  setForecastError(getErrorMessage(failure));
                } finally {
                  setForecastBusy(false);
                }
              }}
            >
              <Field label="Expected harvest date" required>
                <Input
                  type="date"
                  required
                  value={forecastDate}
                  onChange={(event) => setForecastDate(event.target.value)}
                />
              </Field>
              <Field label="Estimated quantity (kg)" required>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={forecastQuantity}
                  onChange={(event) => setForecastQuantity(event.target.value)}
                />
              </Field>
            </form>
          </Modal>

          <ListingModal
            stock={listingStock}
            sources={listingSources}
            onClose={() => setListingStock(null)}
            onSaved={() => {
              setListingStock(null);
              toast({
                title: "Listing published",
                description: "Buyers can now submit private offers on this lot.",
                variant: "success",
              });
              refreshAll();
            }}
          />

          <LocalBuyModal
            stock={localBuyStock}
            onClose={() => setLocalBuyStock(null)}
            onSaved={() => {
              setLocalBuyStock(null);
              toast({ title: "Local sale recorded", variant: "success" });
              refreshAll();
            }}
          />

          <CancelListingModal
            listing={cancelTarget?.listing ?? null}
            stock={cancelTarget?.stock ?? null}
            onClose={() => setCancelTarget(null)}
            onCancelled={(restored) => {
              const grade = gradeLabel(cancelTarget?.stock.quality_grade);
              setCancelTarget(null);
              toast({
                title: "Listing cancelled",
                description: `${kg(restored)} remaining in ${grade} stock.`,
                variant: "success",
              });
              refreshAll();
            }}
            onError={refreshAll}
          />
        </>
      ) : null}

      <AdjustStockModal
        stock={adjustStock}
        onClose={() => setAdjustStock(null)}
        onSaved={() => {
          setAdjustStock(null);
          toast({ title: "Remaining stock updated", variant: "success" });
          refreshAll();
        }}
      />
    </div>
  );
}

function HarvestModal({
  open,
  onClose,
  cycle,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  cycle: Cycle | null;
  onSaved: () => void;
}) {
  const [grade, setGrade] = useState<string>(GRADES[0].value);
  const [harvested, setHarvested] = useState("");
  const [remaining, setRemaining] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setGrade(GRADES[0].value);
      setHarvested("");
      setRemaining("");
      setError(null);
    }
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cycle) return;
    setSaving(true);
    setError(null);
    try {
      await createStock({
        cycle_id: cycle.id,
        quantity_harvested_kg: Number(harvested),
        quantity_remaining_kg: remaining === "" ? Number(harvested) : Number(remaining),
        quality_grade: grade,
      });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add harvest by grade"
      description="Record the kilos harvested for one grade. Add a separate entry for each grade."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="harvest-form" loading={saving}>
            Save harvest
          </Button>
        </>
      }
    >
      <form id="harvest-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Quality grade" required>
          <Select value={grade} onChange={(event) => setGrade(event.target.value)}>
            {GRADES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} — {item.description}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Harvested (kg)" required>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={harvested}
              onChange={(event) => setHarvested(event.target.value)}
              placeholder="2500"
            />
          </Field>
          <Field label="Remaining (kg)" hint="Defaults to harvested.">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={remaining}
              onChange={(event) => setRemaining(event.target.value)}
              placeholder="2500"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function ListingModal({
  stock,
  sources,
  onClose,
  onSaved,
}: {
  stock: Stock | null;
  sources: ListingSource[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [puhunanRates, setPuhunanRates] = useState<Record<number, string>>({});
  const [minimumBid, setMinimumBid] = useState("");
  const [price, setPrice] = useState("");
  const [transport, setTransport] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stock) {
      const initial = sources.find((source) => source.stock.id === stock.id);
      setSelectedIds(initial ? [stock.id] : []);
      setQuantities(
        initial ? { [stock.id]: String(num(stock.quantity_remaining_kg)) } : {},
      );
      setPuhunanRates(
        Object.fromEntries(
          sources.map(({ stock: sourceStock, cycle: sourceCycle }) => [
            sourceStock.id,
            String(puhunanPerKg(sourceCycle)),
          ]),
        ),
      );
      setPrice("");
      setMinimumBid("");
      setTransport(true);
      setError(null);
    }
  }, [stock, sources]);

  const selectedSources = sources.filter(({ stock: sourceStock }) =>
    selectedIds.includes(sourceStock.id),
  );
  const sourceCycle = selectedSources[0]?.cycle;
  const selectedCropId = sourceCycle?.crop_id;
  const { data: marketReferences } = useAsync(async () => {
    if (!selectedCropId) return [];
    const response = await api.get<
      Array<{
        id: number;
        crop_id: number;
        avg_price?: string | number | null;
        region?: string | null;
        unit?: string | null;
        currency?: string | null;
        source?: string | null;
        price_date?: string | null;
      }>
    >("/api/crop-market-prices", { params: { crop_id: selectedCropId } });
    return response.data;
  }, [selectedCropId]);
  const region = sourceCycle?.farmer?.region?.trim().toLowerCase();
  const province = sourceCycle?.farmer?.province?.trim().toLowerCase();
  const usable = (marketReferences ?? []).filter(
    (item) =>
      item.crop_id === selectedCropId &&
      item.unit?.trim().toLowerCase() === "kg" &&
      ["php", ""].includes(item.currency?.trim().toLowerCase() ?? "") &&
      item.source &&
      !/sample|demo/i.test(item.source) &&
      item.price_date &&
      num(item.avg_price) > 0,
  );
  const regional = usable.find((item) => {
    const label = item.region?.trim().toLowerCase();
    return Boolean(label && (label === region || label === province));
  });
  const national = usable.find((item) => item.region?.trim().toLowerCase() === "national");
  const marketPrice = regional ?? national;
  const totalQuantity = selectedSources.reduce(
    (total, { stock: sourceStock }) => total + (Number(quantities[sourceStock.id]) || 0),
    0,
  );
  const totalPuhunan = selectedSources.reduce(
    (total, { stock: sourceStock }) =>
      total +
      (Number(quantities[sourceStock.id]) || 0) *
        (Number(puhunanRates[sourceStock.id]) || 0),
    0,
  );
  const breakEven = totalQuantity > 0 ? totalPuhunan / totalQuantity : 0;
  const suggestedMinimum =
    Math.ceil(Math.max(breakEven, num(marketPrice?.avg_price)) * 100) / 100;

  function toggleSource(source: ListingSource, checked: boolean) {
    const sourceId = source.stock.id;
    if (checked) {
      setSelectedIds((current) => [...current, sourceId]);
      setQuantities((current) => ({
        ...current,
        [sourceId]: String(num(source.stock.quantity_remaining_kg)),
      }));
      setPuhunanRates((current) => ({
        ...current,
        [sourceId]: current[sourceId] ?? String(puhunanPerKg(source.cycle)),
      }));
    } else {
      setSelectedIds((current) => current.filter((id) => id !== sourceId));
      setQuantities((current) => {
        const next = { ...current };
        delete next[sourceId];
        return next;
      });
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stock) return;
    setSaving(true);
    setError(null);
    try {
      const components = selectedSources.map(({ stock: sourceStock }) => ({
        stock_id: sourceStock.id,
        quantity_kg: Number(quantities[sourceStock.id]),
        puhunan_per_kg: Number(puhunanRates[sourceStock.id]),
      }));
      if (components.length === 0 || components.some((component) => component.quantity_kg <= 0)) {
        throw new Error("Select at least one source lot and enter a positive quantity.");
      }
      if (
        selectedSources.some(
          ({ stock: sourceStock, cycle: itemCycle }) =>
            itemCycle.crop_id !== selectedCropId ||
            Number(quantities[sourceStock.id]) > num(sourceStock.quantity_remaining_kg),
        )
      ) {
        throw new Error("Use available quantities from lots of the same crop.");
      }
      if (
        components.some(
          (component) =>
            !Number.isFinite(component.puhunan_per_kg) || component.puhunan_per_kg < 0,
        )
      ) {
        throw new Error("Enter a valid non-negative puhunan per kg for every source lot.");
      }

      await createListing({
        components,
        asking_price_per_kg: Number(price),
        minimum_bid_per_kg: minimumBid.trim() ? Number(minimumBid) : undefined,
        is_transportation_avail: transport,
        status: "available",
      });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(stock)}
      onClose={onClose}
      title="Publish a single or mixed listing"
      description={
        stock
          ? "Choose one or more stock lots from the same crop. Each source lot keeps its own grade, batch, and puhunan allocation."
          : undefined
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="listing-form"
            loading={saving}
            disabled={selectedSources.length === 0}
          >
            Publish listing
          </Button>
        </>
      }
    >
      <form id="listing-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-stone-200 p-3">
          {sources.map((source) => {
            const sourceStock = source.stock;
            const selected = selectedIds.includes(sourceStock.id);
            const cropMismatch =
              selectedCropId !== undefined && source.cycle.crop_id !== selectedCropId;

            return (
              <div key={sourceStock.id} className="rounded-lg bg-stone-50 p-3">
                <label className="flex items-start gap-2 text-xs font-semibold text-stone-800">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={cropMismatch && !selected}
                    onChange={(event) => toggleSource(source, event.target.checked)}
                  />
                  <span>
                    Lot #{sourceStock.id} · {gradeLabel(sourceStock.quality_grade)} · Cycle #
                    {source.cycle.id}
                    <span className="mt-1 block font-normal text-stone-500">
                      {kg(sourceStock.quantity_remaining_kg)} available
                    </span>
                  </span>
                </label>
                {selected ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Quantity from this lot (kg)" required>
                      <Input
                        type="number"
                        min="0.01"
                        max={num(sourceStock.quantity_remaining_kg)}
                        step="0.01"
                        required
                        value={quantities[sourceStock.id] ?? ""}
                        onChange={(event) =>
                          setQuantities((current) => ({
                            ...current,
                            [sourceStock.id]: event.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field label="Puhunan per kg (₱)" required>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={puhunanRates[sourceStock.id] ?? ""}
                        onChange={(event) =>
                          setPuhunanRates((current) => ({
                            ...current,
                            [sourceStock.id]: event.target.value,
                          }))
                        }
                      />
                    </Field>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {suggestedMinimum > 0 ? (
            <div className="space-y-1 rounded-lg border p-3 text-sm sm:col-span-2">
              <p>Suggested minimum {peso(suggestedMinimum)}/kg</p>
              <p className="text-xs text-stone-600">
                {marketPrice
                  ? `Production cost and ${regional ? "regional" : "national"} reference · ${marketPrice.source} · ${dateLabel(marketPrice.price_date)}`
                  : "Production cost only. No applicable dated market reference."}
              </p>
              {sourceCycle?.crop?.agronomy_profile?.harvest_months?.length ? (
                <p className="text-xs text-stone-600">
                  Reference harvest months ·{" "}
                  {sourceCycle.crop.agronomy_profile.harvest_months
                    .map((month) =>
                      new Intl.DateTimeFormat("en-PH", {
                        month: "short",
                        timeZone: "UTC",
                      }).format(new Date(Date.UTC(2000, month - 1, 1))),
                    )
                    .join(", ")}
                </p>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMinimumBid(suggestedMinimum.toFixed(2))}
              >
                Use as minimum
              </Button>
            </div>
          ) : null}
          <Field
            label="Confirmed minimum bid (₱/kg)"
            hint="Optional. Bids below this amount are rejected."
          >
            <Input
              type="number"
              min="0.01"
              max="99999999.99"
              step="0.01"
              value={minimumBid}
              onChange={(event) => setMinimumBid(event.target.value)}
            />
          </Field>
          <Field label="Asking price (₱/kg)" required>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder={breakEven > 0 ? round(breakEven, 2).toFixed(2) : "0.00"}
            />
          </Field>
          <div className="rounded-xl bg-stone-50 p-3 text-xs sm:col-span-2">
            <p className="flex justify-between gap-2">
              <span className="text-stone-500">Combined quantity</span>
              <strong>{kg(totalQuantity)}</strong>
            </p>
            <p className="mt-2 flex justify-between gap-2">
              <span className="text-stone-500">Allocated puhunan</span>
              <strong>{peso(totalPuhunan)}</strong>
            </p>
            <p className="mt-2 flex justify-between gap-2">
              <span className="text-stone-500">Weighted break-even</span>
              <strong>{peso(breakEven)}/kg</strong>
            </p>
          </div>
        </div>
        <Alert tone="info" title="Mixed listing allocation">
          Quantity is reserved from each source lot when published. Puhunan is calculated as the
          quantity from each lot multiplied by its entered puhunan per kg.
        </Alert>
        <Checkbox
          label="Transportation available"
          description="Show buyers that you can arrange delivery. Deliver trips can add GPS distance and delivery cost."
          checked={transport}
          onChange={(event) => setTransport(event.target.checked)}
        />
      </form>
    </Modal>
  );
}

function LocalBuyModal({
  stock,
  onClose,
  onSaved,
}: {
  stock: Stock | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxAvailable = stock ? num(stock.quantity_remaining_kg) : 0;

  useEffect(() => {
    if (stock) {
      setQuantity("");
      setPrice("");
      setError(null);
    }
  }, [stock]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stock) return;
    setSaving(true);
    setError(null);
    try {
      const quantityValue = Number(quantity);
      await createLocalBuy({
        stock_id: stock.id,
        quantity: quantityValue,
        price_per_kg: Number(price),
      });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(stock)}
      onClose={onClose}
      title="Record a local sale"
      description={
        stock ? `${gradeLabel(stock.quality_grade)} · ${kg(maxAvailable)} available.` : undefined
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="local-buy-form" loading={saving}>
            Record sale
          </Button>
        </>
      }
    >
      <form id="local-buy-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Quantity sold (kg)" required>
            <Input
              type="number"
              min="0.01"
              max={maxAvailable}
              step="0.01"
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="300"
            />
          </Field>
          <Field label="Price (₱/kg)" required>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder="56.00"
            />
          </Field>
        </div>
        {quantity && price ? (
          <div className="rounded-xl bg-stone-50 p-4">
            <div className="flex justify-between text-sm">
              <span className="text-stone-500">Sale value</span>
              <span className="font-semibold text-stone-900">
                {peso(Number(quantity) * Number(price))}
              </span>
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

function AdjustStockModal({
  stock,
  onClose,
  onSaved,
}: {
  stock: Stock | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [remaining, setRemaining] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stock) {
      setRemaining(String(num(stock.quantity_remaining_kg)));
      setError(null);
    }
  }, [stock]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stock) return;
    setSaving(true);
    setError(null);
    try {
      await updateStock(stock.id, { quantity_remaining_kg: Number(remaining) });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(stock)}
      onClose={onClose}
      title="Adjust remaining stock"
      description={
        stock
          ? `${gradeLabel(stock.quality_grade)} · harvested ${kg(stock.quantity_harvested_kg)}.`
          : undefined
      }
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="adjust-stock-form" loading={saving}>
            Save remaining
          </Button>
        </>
      }
    >
      <form id="adjust-stock-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Remaining kilos" required>
          <Input
            type="number"
            min="0"
            step="0.01"
            required
            value={remaining}
            onChange={(event) => setRemaining(event.target.value)}
          />
        </Field>
        <p className="text-[11px] text-stone-400">
          Use this only for corrections. Listing and local sales update stock automatically.
        </p>
      </form>
    </Modal>
  );
}