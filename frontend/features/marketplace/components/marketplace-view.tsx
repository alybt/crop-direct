"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { listListings } from "@/shared/api/resources";
import type { Listing } from "@/shared/types";
import { GRADES } from "@/shared/constants";
import { listingAvailable } from "@/shared/lib/finance";
import { listingGradeLabel } from "@/shared/lib/listings";
import { displayName, gradeLabel, gradeTone, kg, num, peso } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Input, Select, Checkbox } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  ArrowRight,
  Filter,
  Handshake,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Truck,
} from "@/shared/ui/icons";

type SortKey = "newest" | "price-low" | "price-high" | "quantity";

export function MarketplaceView() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync<Listing[]>(
    () => listListings({ status: "available" }),
    [],
  );

  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState("all");
  const [transportOnly, setTransportOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("newest");

  const listings = useMemo(() => data ?? [], [data]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = listings.filter((listing) => {
      const matchesSearch =
        !query ||
        (listing.stock?.cycle?.crop?.crop_name ?? "").toLowerCase().includes(query) ||
        displayName(listing.stock?.cycle?.farmer).toLowerCase().includes(query) ||
        listingGradeLabel(listing).toLowerCase().includes(query);
      const matchesGrade =
        grade === "all"
        || (listing.components?.length
          ? listing.components.some((component) => gradeLabel(component.stock?.quality_grade) === grade)
          : gradeLabel(listing.stock?.quality_grade) === grade);
      const matchesTransport = !transportOnly || Boolean(listing.is_transportation_avail);
      return matchesSearch && matchesGrade && matchesTransport;
    });

    return [...result].sort((a, b) => {
      if (sort === "price-low") return num(a.asking_price_per_kg) - num(b.asking_price_per_kg);
      if (sort === "price-high") return num(b.asking_price_per_kg) - num(a.asking_price_per_kg);
      if (sort === "quantity") return num(b.quantity_kg) - num(a.quantity_kg);
      return b.id - a.id;
    });
  }, [listings, search, grade, transportOnly, sort]);

  const totalKg = listings.reduce((total, listing) => total + listingAvailable(listing), 0);
  const avgPrice =
    listings.length > 0
      ? listings.reduce((total, listing) => total + num(listing.asking_price_per_kg), 0) /
        listings.length
      : 0;
  const transportCount = listings.filter((listing) => listing.is_transportation_avail).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketplace"
        title="Verified mango lots"
        description="Browse harvest lots by grade and asking price. Buyer offers stay private to the listing and the seller."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {user?.role === "manager" ? (
              <LinkButton href="/harvest" size="sm">
                <Store size={14} /> Publish a lot
              </LinkButton>
            ) : user?.role === "buyer" ? (
              <LinkButton href="/offers" size="sm">
                <Handshake size={14} /> My offers
              </LinkButton>
            ) : null}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load marketplace">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Available lots"
          value={String(listings.length)}
          hint="Live marketplace listings"
          icon={<Store size={17} />}
        />
        <StatCard
          label="Available volume"
          value={kg(totalKg)}
          hint="Across all grades"
          icon={<Package size={17} />}
          tone="mango"
        />
        <StatCard
          label="Average asking price"
          value={`${peso(avgPrice)} / kg`}
          hint="Simple average, not weighted"
          icon={<Handshake size={17} />}
          tone="blue"
        />
        <StatCard
          label="Transport offered"
          value={`${transportCount} lot${transportCount === 1 ? "" : "s"}`}
          hint="Seller can arrange delivery"
          icon={<Truck size={17} />}
          tone="violet"
        />
      </div>

      <Card>
        <CardContent className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr_auto] lg:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-500">
              Search crop, manager, grade
            </label>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search marketplace…"
                className="pl-9"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-500">Grade</label>
            <Select value={grade} onChange={(event) => setGrade(event.target.value)}>
              <option value="all">All grades</option>
              {GRADES.map((item) => (
                <option key={item.value} value={item.label}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-500">Sort by</label>
            <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
              <option value="newest">Newest first</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
              <option value="quantity">Largest volume</option>
            </Select>
          </div>
          <div className="pb-1">
            <Checkbox
              label="Transport only"
              description="Seller can deliver"
              checked={transportOnly}
              onChange={(event) => setTransportOnly(event.target.checked)}
              className="border-stone-200"
            />
          </div>
        </CardContent>
      </Card>

      {loading && listings.length === 0 ? (
        <PageLoading label="Loading marketplace lots…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Filter size={22} />}
          title={listings.length === 0 ? "No live listings yet" : "No lots match your filters"}
          description={
            listings.length === 0
              ? "Managers publish lots from their harvest page. Check back shortly."
              : "Try clearing the search, grade, or transport filter."
          }
          action={
            listings.length > 0 ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setGrade("all");
                  setTransportOnly(false);
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((listing) => {
            const available = listingAvailable(listing);
            const value = available * num(listing.asking_price_per_kg);
            const manager = listing.stock?.cycle?.farmer;
            return (
              <Link
                key={listing.id}
                href={`/marketplace/${listing.id}`}
                className="group flex flex-col rounded-2xl border border-stone-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg hover:shadow-stone-900/5"
              >
                <div className="flex items-start justify-between gap-2">
                  <Badge tone={gradeTone(listing.stock?.quality_grade)}>
                    {listingGradeLabel(listing)}
                  </Badge>
                  <Badge tone={listing.is_transportation_avail ? "emerald" : "stone"}>
                    {listing.is_transportation_avail ? (
                      <>
                        <Truck size={11} /> Transport
                      </>
                    ) : (
                      "Pickup"
                    )}
                  </Badge>
                </div>

                <h3 className="mt-3 text-base font-semibold tracking-tight text-stone-900 group-hover:text-brand-800">
                  {listing.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-500">
                  <MapPin size={12} /> Zamboanga Sibugay
                </p>
                {listing.components && listing.components.length > 1 ? (
                  <p className="mt-2 text-[11px] leading-5 text-stone-500">
                    Mix: {listing.components.map((component) =>
                      `${gradeLabel(component.stock?.quality_grade)} · ${kg(component.quantity_kg)}`
                    ).join(" + ")}
                  </p>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-stone-50 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-stone-400">Available</p>
                    <p className="mt-0.5 text-sm font-semibold text-stone-900">{kg(available)}</p>
                  </div>
                  <div className="rounded-xl bg-brand-50 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-brand-600">Asking</p>
                    <p className="mt-0.5 text-sm font-semibold text-brand-800">
                      {peso(listing.asking_price_per_kg)}/kg
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-stone-600">
                      {manager ? displayName(manager) : "Manager"}
                    </p>
                    <p className="text-[10px] text-stone-400">Lot value {peso(value)}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                    View <ArrowRight size={13} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Alert tone="info" title="Private offers keep negotiations fair">
        <span className="flex flex-wrap items-center gap-1.5">
          <ShieldCheck size={13} /> Buyers only see their own offer. Sellers see every bid and rank
          them by true net profit after puhunan and transport.
        </span>
      </Alert>
    </div>
  );
}
