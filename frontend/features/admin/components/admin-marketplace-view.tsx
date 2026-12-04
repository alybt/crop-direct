"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  adminRejectOffer,
  adminUpdateDealTerms,
  adminUpdateListing,
  listAdminMarketplaceEdits,
  listDeals,
  listListings,
  listOffers,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { AdminMarketplaceEdit, Deal, Listing, Offer } from "@/shared/types";
import { displayName, kg, peso, titleCase, dateLabel, dateTimeLabel } from "@/shared/lib/format";
import { listingCropLabel } from "@/shared/lib/listings";
import {
  DEAL_STATUS_LABELS,
  DEAL_STATUS_TONES,
  OFFER_STATUS_LABELS,
  OFFER_STATUS_TONES,
} from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Modal } from "@/shared/ui/modal";
import { Tabs } from "@/shared/ui/tabs";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  Handshake,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Store,
  Wallet,
} from "@/shared/ui/icons";

type OperationsTab = "listings" | "offers" | "deals" | "history";
type ActionTarget =
  | { kind: "listing"; item: Listing }
  | { kind: "offer"; item: Offer }
  | { kind: "deal"; item: Deal };

const CLOSED_DEAL_STATUSES = new Set(["completed", "cancelled", "returned"]);

export function AdminMarketplaceView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<OperationsTab>("listings");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [target, setTarget] = useState<ActionTarget | null>(null);
  const [reason, setReason] = useState("");
  const [listingPrice, setListingPrice] = useState("");
  const [listingStatus, setListingStatus] = useState("available");
  const [transportAvailable, setTransportAvailable] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isAdmin = user?.role === "admin";
  const listingsQuery = useAsync(() => isAdmin ? listListings() : Promise.resolve([]), [user?.id, isAdmin]);
  const offersQuery = useAsync(() => isAdmin ? listOffers() : Promise.resolve([]), [user?.id, isAdmin]);
  const dealsQuery = useAsync(() => isAdmin ? listDeals() : Promise.resolve([]), [user?.id, isAdmin]);
  const editsQuery = useAsync(() => isAdmin ? listAdminMarketplaceEdits() : Promise.resolve([]), [user?.id, isAdmin]);

  const listings = useMemo(() => listingsQuery.data ?? [], [listingsQuery.data]);
  const offers = useMemo(() => offersQuery.data ?? [], [offersQuery.data]);
  const deals = useMemo(() => dealsQuery.data ?? [], [dealsQuery.data]);
  const edits = useMemo(() => editsQuery.data ?? [], [editsQuery.data]);
  const query = search.trim().toLowerCase();

  const filteredListings = listings.filter((listing) => {
    const matchesStatus = statusFilter === "all" || (listing.status ?? "available") === statusFilter;
    const text = [
      listingCropLabel(listing),
      listing.stock?.cycle?.farmer ? displayName(listing.stock.cycle.farmer) : "",
      listing.id,
    ].join(" ").toLowerCase();
    return matchesStatus && (!query || text.includes(query));
  });
  const filteredOffers = offers.filter((offer) => {
    const matchesStatus = statusFilter === "all" || offer.status === statusFilter;
    const text = [
      offer.id,
      offer.buyer ? displayName(offer.buyer) : "",
      listingCropLabel(offer.listing),
      offer.listing?.stock?.cycle?.farmer
        ? displayName(offer.listing.stock.cycle.farmer)
        : "",
    ].join(" ").toLowerCase();
    return matchesStatus && (!query || text.includes(query));
  });
  const filteredDeals = deals.filter((deal) => {
    const matchesStatus = statusFilter === "all" || deal.status === statusFilter;
    const text = [
      deal.id,
      deal.offer?.buyer ? displayName(deal.offer.buyer) : "",
      deal.offer?.listing ? listingCropLabel(deal.offer.listing) : "",
      deal.offer?.listing?.stock?.cycle?.farmer
        ? displayName(deal.offer.listing.stock.cycle.farmer)
        : "",
    ].join(" ").toLowerCase();
    return matchesStatus && (!query || text.includes(query));
  });

  if (!user) return null;
  if (user.role !== "admin") {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Marketplace operations" />
        <Alert tone="warning" title="Admin access required">
          Only administrators can review marketplace records or make operational changes.
        </Alert>
      </div>
    );
  }

  const loading =
    listingsQuery.loading || offersQuery.loading || dealsQuery.loading || editsQuery.loading;
  const initialLoading =
    loading &&
    !listingsQuery.data &&
    !offersQuery.data &&
    !dealsQuery.data &&
    !editsQuery.data;
  if (initialLoading) return <PageLoading label="Loading marketplace operations..." />;

  const refresh = () => {
    void listingsQuery.refetch();
    void offersQuery.refetch();
    void dealsQuery.refetch();
    void editsQuery.refetch();
  };

  function openTarget(next: ActionTarget) {
    setTarget(next);
    setReason("");
    setFormError(null);
    if (next.kind === "listing") {
      setListingPrice(String(next.item.asking_price_per_kg ?? ""));
      setListingStatus(next.item.status ?? "available");
      setTransportAvailable(Boolean(next.item.is_transportation_avail));
    } else if (next.kind === "deal") {
      setDeliveryDate(next.item.delivery_date?.slice(0, 10) ?? "");
      setDueDate(next.item.due_date?.slice(0, 10) ?? "");
      setPaymentTerms(next.item.payment_terms ?? "");
    }
  }

  async function saveAction() {
    if (!target) return;
    if (!reason.trim()) {
      setFormError("A reason is required and will be included in the edit history.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (target.kind === "listing") {
        const price = Number(listingPrice);
        if (!Number.isFinite(price) || price < 0) {
          setFormError("Enter a valid asking price.");
          return;
        }
        await adminUpdateListing(target.item.id, {
          asking_price_per_kg: price,
          is_transportation_avail: transportAvailable,
          status: listingStatus,
          reason: reason.trim(),
        });
        toast({ title: "Listing updated", description: "The change was added to the audit history.", variant: "success" });
      } else if (target.kind === "offer") {
        await adminRejectOffer(target.item.id, reason.trim());
        toast({ title: "Offer rejected", description: "The decision was added to the audit history.", variant: "success" });
      } else {
        await adminUpdateDealTerms(target.item.id, {
          delivery_date: deliveryDate || null,
          due_date: dueDate || null,
          payment_terms: paymentTerms.trim() || null,
          reason: reason.trim(),
        });
        toast({ title: "Deal terms updated", description: "The correction was added to the audit history.", variant: "success" });
      }

      setTarget(null);
      void listingsQuery.refetch();
      void offersQuery.refetch();
      void dealsQuery.refetch();
      void editsQuery.refetch();
    } catch (error: unknown) {
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const errors = [
    listingsQuery.error,
    offersQuery.error,
    dealsQuery.error,
    editsQuery.error,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Marketplace operations"
        description="Review listings, moderate offers, and correct deal terms. Admin actions require a reason and are recorded in the edit history."
        actions={
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {errors.length ? (
        <Alert tone="error" title="Some marketplace data could not be loaded">
          {errors.join(" · ")}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Listings" value={String(listings.length)} hint="All marketplace lots" icon={<Store size={17} />} />
        <StatCard label="Pending offers" value={String(offers.filter((offer) => offer.status === "pending").length)} hint="Awaiting seller decisions" icon={<Handshake size={17} />} tone="mango" />
        <StatCard label="Active deals" value={String(deals.filter((deal) => !CLOSED_DEAL_STATUSES.has(deal.status ?? "")).length)} hint="Still in progress" icon={<Wallet size={17} />} tone="blue" />
      </div>

      <Tabs
        value={tab}
        onChange={(value) => {
          setTab(value as OperationsTab);
          setSearch("");
          setStatusFilter("all");
        }}
        items={[
          { value: "listings", label: "Listings", count: listings.length },
          { value: "offers", label: "Offers", count: offers.length },
          { value: "deals", label: "Deals", count: deals.length },
          { value: "history", label: "Edit history", count: edits.length },
        ]}
      />

      {tab !== "history" ? (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <Field label="Search">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search crop, buyer, seller, or ID..."
            />
          </Field>
          <Field label="Status">
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {(tab === "listings"
                ? ["available", "active", "paused", "completed", "cancelled"]
                : tab === "offers"
                  ? ["pending", "accepted", "lost", "rejected", "withdrawn", "expired"]
                  : [
                      "pending_downpayment",
                      "buyer_confirmed",
                      "locked",
                      "discount_pending",
                      "discount_approved",
                      "discount_rejected",
                      "in_transit",
                      "at_center",
                      "checking",
                      "inspected",
                      "completed",
                      "cancelled",
                      "returned",
                    ]
              ).map((status) => (
                <option key={status} value={status}>{titleCase(status.replaceAll("_", " "))}</option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}

      {tab === "listings" ? (
        <ListingsTable items={filteredListings} onEdit={(item) => openTarget({ kind: "listing", item })} />
      ) : null}
      {tab === "offers" ? (
        <OffersTable items={filteredOffers} onReject={(item) => openTarget({ kind: "offer", item })} />
      ) : null}
      {tab === "deals" ? (
        <DealsTable
          items={filteredDeals}
          onEditTerms={(item) => openTarget({ kind: "deal", item })}
        />
      ) : null}
      {tab === "history" ? <EditHistory items={edits} /> : null}

      <Modal
        open={target !== null}
        onClose={() => {
          if (!saving) setTarget(null);
        }}
        title={
          target?.kind === "listing"
            ? `Edit listing #${target.item.id}`
            : target?.kind === "offer"
              ? `Reject offer #${target.item.id}`
              : target
                ? `Edit deal #${target.item.id} terms`
                : "Marketplace action"
        }
        description={
          target?.kind === "offer"
            ? "Offer prices are not editable by administrators. Rejection requires a reason and does not create a deal."
            : "Enter a reason for this change. It will be retained with the before-and-after values."
        }
        dismissible={!saving}
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={saving}>Cancel</Button>
            <Button
              variant={target?.kind === "offer" ? "danger" : "primary"}
              onClick={() => void saveAction()}
              loading={saving}
            >
              {target?.kind === "offer" ? "Reject offer" : "Save change"}
            </Button>
          </>
        }
      >
        {target?.kind === "listing" ? (
          <div className="space-y-4">
            <Field label="Asking price per kg">
              <Input type="number" min="0" step="0.01" value={listingPrice} onChange={(event) => setListingPrice(event.target.value)} />
            </Field>
            <Field label="Listing status">
              <Select value={listingStatus} onChange={(event) => setListingStatus(event.target.value)}>
                <option value="available">Available</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                {target.item.status === "cancelled" ? <option value="cancelled">Cancelled</option> : null}
                {target.item.status === "completed" ? <option value="completed">Completed</option> : null}
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm text-stone-700">
              <input type="checkbox" checked={transportAvailable} onChange={(event) => setTransportAvailable(event.target.checked)} />
              Seller can arrange transportation
            </label>
            {listingStatus === "cancelled" ? (
              <Alert tone="warning" title="Cancel this listing">
                Reserved stock will be restored. Cancellation is blocked while an accepted deal is active.
              </Alert>
            ) : null}
          </div>
        ) : null}
        {target?.kind === "offer" ? (
          <Alert tone="warning" title="This will reject the buyer’s offer">
            The offer price and buyer-submitted details remain unchanged. The seller remains responsible for awarding offers.
          </Alert>
        ) : null}
        {target?.kind === "deal" ? (
          <div className="space-y-4">
            <Alert tone="info" title="Financial values are protected">
              These fields correct delivery and payment terms only. Agreed price, payment records, inspection results, and deal status are not editable here.
            </Alert>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Delivery date">
                <Input type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} />
              </Field>
              <Field label="Payment due date">
                <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </Field>
            </div>
            <Field label="Payment terms">
              <Textarea value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} maxLength={2000} />
            </Field>
          </div>
        ) : null}
        {target ? (
          <Field label="Reason for this action" required className="mt-4">
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} placeholder="Explain why this administrative change is needed..." />
          </Field>
        ) : null}
        {formError ? <Alert tone="error" title="Could not save this change" className="mt-4">{formError}</Alert> : null}
      </Modal>
    </div>
  );
}

function ListingsTable({ items, onEdit }: { items: Listing[]; onEdit: (item: Listing) => void }) {
  if (items.length === 0) return <EmptyState icon={<Store size={22} />} title="No listings found" description="Try another search or status filter." />;
  return (
    <Card>
      <CardHeader><CardTitle>Marketplace listings</CardTitle></CardHeader>
      <CardContent className="p-0">
        <TableWrap>
          <THead><TR><TH>Lot</TH><TH>Seller</TH><TH>Quantity</TH><TH>Asking price</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>
            {items.map((listing) => (
              <TR key={listing.id}>
                <TD><p className="font-semibold text-stone-900">{listingCropLabel(listing)}</p><p className="text-xs text-stone-400">Listing #{listing.id}</p></TD>
                <TD>{listing.stock?.cycle?.farmer ? displayName(listing.stock.cycle.farmer) : "—"}</TD>
                <TD>{kg(listing.quantity_kg ?? 0)}</TD>
                <TD>{peso(listing.asking_price_per_kg ?? 0)}/kg</TD>
                <TD><Badge tone={listing.status === "available" || listing.status === "active" ? "emerald" : "stone"} dot>{titleCase(listing.status ?? "available")}</Badge></TD>
                <TD><Button size="sm" variant="outline" onClick={() => onEdit(listing)} disabled={listing.status === "completed" || listing.status === "cancelled"}><Pencil size={13} /> Edit</Button></TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </CardContent>
    </Card>
  );
}

function OffersTable({ items, onReject }: { items: Offer[]; onReject: (item: Offer) => void }) {
  return (
    <div className="space-y-3">
      <Alert tone="info" title="Offer moderation">
        Admins can reject a pending offer for a documented reason. Changing a bid price or awarding it is intentionally reserved to the buyer or seller.
      </Alert>
      {items.length === 0 ? <EmptyState icon={<Handshake size={22} />} title="No offers found" description="Try another search or status filter." /> : (
        <Card>
          <CardHeader><CardTitle>Buyer offers</CardTitle></CardHeader>
          <CardContent className="p-0">
            <TableWrap>
              <THead><TR><TH>Buyer</TH><TH>Lot</TH><TH>Offer</TH><TH>Valid until</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>
                {items.map((offer) => (
                  <TR key={offer.id}>
                    <TD><p className="font-semibold text-stone-900">{offer.buyer ? displayName(offer.buyer) : "Buyer"}</p><p className="text-xs text-stone-400">Offer #{offer.id}</p></TD>
                    <TD><Link href={`/marketplace/${offer.listing_id}`} className="font-medium text-brand-700 hover:underline">{listingCropLabel(offer.listing)}</Link></TD>
                    <TD>{peso(offer.offered_price_per_kg ?? 0)}/kg</TD>
                    <TD>{dateLabel(offer.valid_until)}</TD>
                    <TD><Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"} dot>{OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}</Badge></TD>
                    <TD>{offer.status === "pending" ? <Button size="sm" variant="danger" onClick={() => onReject(offer)}>Reject</Button> : "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DealsTable({ items, onEditTerms }: { items: Deal[]; onEditTerms: (item: Deal) => void }) {
  if (items.length === 0) return <EmptyState icon={<Wallet size={22} />} title="No deals found" description="Try another search or status filter." />;
  return (
    <Card>
      <CardHeader><div><CardTitle>Marketplace deals</CardTitle><p className="mt-1 text-sm text-stone-500">Open a deal to manage its delivery, inspection, payment, and resolution workflow.</p></div></CardHeader>
      <CardContent className="p-0">
        <TableWrap>
          <THead><TR><TH>Deal</TH><TH>Buyer / seller</TH><TH>Agreed price</TH><TH>Due date</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>
            {items.map((deal) => {
              const status = deal.status ?? "pending_downpayment";
              const listing = deal.offer?.listing;
              return (
                <TR key={deal.id}>
                  <TD><p className="font-semibold text-stone-900">{listing ? listingCropLabel(listing) : `Deal #${deal.id}`}</p><p className="text-xs text-stone-400">Deal #{deal.id}</p></TD>
                  <TD><p>{deal.offer?.buyer ? displayName(deal.offer.buyer) : "Buyer —"}</p><p className="text-xs text-stone-500">{listing?.stock?.cycle?.farmer ? displayName(listing.stock.cycle.farmer) : "Seller —"}</p></TD>
                  <TD>{peso(deal.agreed_price_per_kg ?? deal.agree_price_per_kg ?? 0)}/kg</TD>
                  <TD>{dateLabel(deal.due_date)}</TD>
                  <TD><Badge tone={DEAL_STATUS_TONES[status] ?? "stone"} dot>{DEAL_STATUS_LABELS[status] ?? titleCase(status.replaceAll("_", " "))}</Badge></TD>
                  <TD><div className="flex gap-2"><LinkButton href={`/deals/${deal.id}`} size="sm" variant="outline">Open <ArrowRight size={13} /></LinkButton>{!CLOSED_DEAL_STATUSES.has(status) ? <Button size="sm" variant="ghost" onClick={() => onEditTerms(deal)}>Edit terms</Button> : null}</div></TD>
                </TR>
              );
            })}
          </TBody>
        </TableWrap>
      </CardContent>
    </Card>
  );
}

function EditHistory({ items }: { items: AdminMarketplaceEdit[] }) {
  if (items.length === 0) return <EmptyState icon={<ShieldCheck size={22} />} title="No admin edits yet" description="Reasoned listing, offer, and deal-term changes will appear here." />;
  return (
    <Card>
      <CardHeader><div><CardTitle>Marketplace edit history</CardTitle><p className="mt-1 text-sm text-stone-500">Latest 50 administrative changes, including editor, reason, and before/after values.</p></div></CardHeader>
      <CardContent className="space-y-3">
        {items.map((edit) => (
          <div key={edit.id} className="rounded-xl border border-stone-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-stone-900">{titleCase(edit.action.replaceAll("_", " "))} · {titleCase(edit.target_type)} #{edit.target_id}</p>
                <p className="mt-0.5 text-xs text-stone-500">{edit.editor_name} · {dateTimeLabel(edit.created_at)}</p>
              </div>
              <Badge tone="stone">Audit #{edit.id}</Badge>
            </div>
            <p className="mt-3 text-sm text-stone-700"><span className="font-semibold">Reason:</span> {edit.reason}</p>
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <ValueSummary label="Before" values={edit.old_values} />
              <ValueSummary label="After" values={edit.new_values} />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ValueSummary({ label, values }: { label: string; values: AdminMarketplaceEdit["old_values"] }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3">
      <p className="mb-1 font-semibold uppercase tracking-wide text-stone-400">{label}</p>
      {Object.entries(values).map(([key, value]) => (
        <p key={key} className="text-stone-700">{titleCase(key.replaceAll("_", " "))}: {value === null ? "—" : String(value)}</p>
      ))}
    </div>
  );
}
