"use client";

import { useEffect, useState } from "react";
import { getErrorMessage } from "@/shared/api/client";
import { kg } from "@/shared/lib/format";
import { cancelListingAndRestoreStock, listingRestock } from "@/shared/lib/listings";
import type { Listing, Stock } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";

export function CancelListingModal({
  listing,
  stock,
  onClose,
  onCancelled,
  onError,
}: {
  listing: Listing | null;
  stock: Stock | null;
  onClose: () => void;
  onCancelled: (restoredKg: number) => void;
  onError?: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [listing?.id]);

  if (!listing || !stock) return null;

  const activeListing = listing;
  const activeStock = stock;
  const { listingKg, currentKg, restoredKg } = listingRestock(activeListing, activeStock);

  async function handleCancel() {
    setSaving(true);
    setError(null);
    try {
      const restored = await cancelListingAndRestoreStock(activeListing, activeStock);
      onCancelled(restored);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
      onError?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(listing && stock)}
      onClose={onClose}
      title="Cancel this listing?"
      description="The lot leaves the marketplace and each source lot's kilos return to its stock."
      size="sm"
      dismissible={!saving}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Keep listing
          </Button>
          <Button variant="danger" onClick={handleCancel} loading={saving}>
            Cancel listing
          </Button>
        </>
      }
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="space-y-2 rounded-xl bg-stone-50 p-4 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">Listed kilos</span>
          <span className="font-semibold text-stone-900">{kg(listingKg)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-stone-500">Current remaining stock</span>
          <span className="font-semibold text-stone-900">{kg(currentKg)}</span>
        </div>
        <div className="flex justify-between gap-3 border-t border-stone-200 pt-2">
          <span className="font-medium text-stone-700">Remaining after cancel</span>
          <span className="font-semibold text-brand-800">{kg(restoredKg)}</span>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-stone-400">
        Listing + current stock = remaining stock. Offers already received stay on record.
      </p>
    </Modal>
  );
}
