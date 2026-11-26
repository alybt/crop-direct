"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  createListing,
  createLocalBuy,
  createStock,
  listCrops,
  updateStock,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Crop, Cycle, Listing, Stock } from "@/shared/types";
import { GRADES } from "@/shared/constants";
import { canCancelListing } from "@/shared/lib/listings";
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

export function HarvestView() {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: cycles, loading, error, refetch } = useAsync<Cycle[]>(
    () => (user ? loadFullCycles(user.id) : Promise.resolve([])),
    [user?.id],
  );
  const { data: crops } = useAsync<Crop[]>(() => listCrops(), []);

  const [cropId, setCropId] = useState<CropSelection>(ALL_CROPS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [stockOpen, setStockOpen] = useState(false);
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
  const listableStock = useMemo(
    () => stocks.find((stock) => num(stock.quantity_remaining_kg) > 0) ?? null,
    [stocks],
  );

  const harvested = totalHarvested(stocks);
  const remaining = totalRemaining(stocks);
  const listed = stocks.reduce(
    (total, stock) =>
      total +
      (stock.listings ?? []).reduce(
        (sum, listing) => sum + (listing.status === "available" ? num(listing.quantity_kg) : 0),
        0,
      ),
    0,
  );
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
        description="Record harvested kilos per grade for each crop cycle, keep remaining stock accurate, and publish marketplace listings without overselling."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStockOpen(true)}
              disabled={!cycle}
            >
              <Plus size={14} /> Add harvest
            </Button>
            <Button
              size="sm"
              onClick={() => setListingStock(listableStock)}
              disabled={!listableStock}
            >
              <Store size={14} /> Create listing
            </Button>
          </>
        }
      />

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
              hint="Available to list or sell locally"
              icon={<Leaf size={17} />}
              tone="mango"
            />
            <StatCard
              label="Active listings"
              value={kg(listed)}
              hint="Committed to marketplace lots"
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
                  const stockListings = stock.listings ?? [];
                  const stockLocal = stock.local_buys ?? [];
                  const stockListed = stockListings.reduce(
                    (total, listing) => total + num(listing.quantity_kg),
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
                                        {kg(listing.quantity_kg)} at{" "}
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
                                  {canCancelListing(listing) ? (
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
                      Remaining stock drops when you publish a listing or record a local sale.
                    </p>
                    <p className="flex gap-2">
                      <Store size={14} className="mt-0.5 shrink-0 text-brand-700" />
                      Marketplace listings show the available kilos, not the full harvest.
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
                  {stocks.flatMap((stock) =>
                    (stock.listings ?? []).map((listing) => (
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
                          <Badge tone={gradeTone(stock.quality_grade)}>
                            {gradeLabel(stock.quality_grade)}
                          </Badge>
                        </TD>
                        <TD>{kg(listing.quantity_kg)}</TD>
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
                            {canCancelListing(listing) ? (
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
                    )),
                  )}
                </TBody>
              </TableWrap>
              {stocks.every((stock) => (stock.listings ?? []).length === 0) ? (
                <p className="px-5 pb-5 text-xs text-stone-400">
                  No listings yet. Use “List” on a grade lot to publish it.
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
          refetch();
        }}
      />

      <ListingModal
        stock={listingStock}
        cycle={cycle}
        onClose={() => setListingStock(null)}
        onSaved={() => {
          setListingStock(null);
          toast({
            title: "Listing published",
            description: "Buyers can now submit private offers on this lot.",
            variant: "success",
          });
          refetch();
        }}
      />

      <LocalBuyModal
        stock={localBuyStock}
        onClose={() => setLocalBuyStock(null)}
        onSaved={() => {
          setLocalBuyStock(null);
          toast({ title: "Local sale recorded", variant: "success" });
          refetch();
        }}
      />

      <AdjustStockModal
        stock={adjustStock}
        onClose={() => setAdjustStock(null)}
        onSaved={() => {
          setAdjustStock(null);
          toast({ title: "Remaining stock updated", variant: "success" });
          refetch();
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
          refetch();
        }}
        onError={refetch}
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
  cycle,
  onClose,
  onSaved,
}: {
  stock: Stock | null;
  cycle: Cycle | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const breakEven = cycle ? breakEvenPrice(cyclePuhunan(cycle), cycleYield(cycle)) : 0;
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [transport, setTransport] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stock) {
      setQuantity(String(num(stock.quantity_remaining_kg)));
      setPrice(String(round(Math.max(breakEven, 1), 2)));
      setTransport(true);
      setError(null);
    }
  }, [stock, breakEven]);

  const available = stock ? num(stock.quantity_remaining_kg) : 0;
  const maxAvailable = available;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stock) return;
    setSaving(true);
    setError(null);
    try {
      const quantityValue = Number(quantity);
      await createListing({
        stock_id: stock.id,
        quantity_kg: quantityValue,
        asking_price_per_kg: Number(price),
        is_transportation_avail: transport,
        status: "available",
      });
      await updateStock(stock.id, {
        quantity_remaining_kg: Math.max(0, maxAvailable - quantityValue),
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
      title="Publish a marketplace listing"
      description={
        stock
          ? `${gradeLabel(stock.quality_grade)} · ${kg(maxAvailable)} available to list.`
          : undefined
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="listing-form" loading={saving} disabled={maxAvailable <= 0}>
            Publish listing
          </Button>
        </>
      }
    >
      <form id="listing-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Quantity to list (kg)" required>
            <Input
              type="number"
              min="0.01"
              max={maxAvailable}
              step="0.01"
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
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
            />
          </Field>
        </div>
        <Alert tone="info" title={`Break-even reference: ${peso(breakEven)}/kg`}>
          The asking price is your public starting point. Buyers submit private offers, and you can
          compare them by true net profit.
        </Alert>
        <Checkbox
          label="Transportation available"
          description="Show buyers that you can arrange delivery. Optional delivery vouchers can add GPS distance and transport cost."
          checked={transport}
          onChange={(event) => setTransport(event.target.checked)}
        />
        <p className="text-[11px] text-stone-400">
          Listing will reduce remaining stock by {kg(quantity || 0)}.
        </p>
        <p className="sr-only">Available: {available}</p>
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
      await updateStock(stock.id, {
        quantity_remaining_kg: Math.max(0, maxAvailable - quantityValue),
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

