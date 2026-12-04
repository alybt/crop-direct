<?php

namespace App\Http\Controllers;

use App\Models\AdminMarketplaceEdit;
use App\Models\Deal;
use App\Models\Listing;
use App\Models\Offer;
use App\Services\ListingCompositionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AdminMarketplaceController extends Controller
{
    public function edits(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'target_type' => 'sometimes|in:listing,offer,deal',
            'per_page' => 'sometimes|integer|min:1|max:100',
        ]);

        $edits = AdminMarketplaceEdit::query()
            ->when(
                $validated['target_type'] ?? null,
                fn ($query, $type) => $query->where('target_type', $type),
            )
            ->latest('id')
            ->paginate($validated['per_page'] ?? 30);

        return response()->json($edits);
    }

    public function updateListing(
        Request $request,
        Listing $listing,
        ListingCompositionService $composition,
    ): JsonResponse {
        $validated = $request->validate([
            'asking_price_per_kg' => 'sometimes|required|numeric|min:0',
            'is_transportation_avail' => 'sometimes|required|boolean',
            'status' => 'sometimes|required|in:available,active,paused,cancelled',
            'reason' => 'required|string|min:3|max:2000',
        ]);
        $reason = trim($validated['reason']);
        $this->ensureReason($reason);
        unset($validated['reason']);
        $this->ensureChangesProvided($validated);

        $listing = DB::transaction(function () use ($listing, $validated, $reason, $request, $composition) {
            $listing = Listing::with(['stock.cycle', 'components'])
                ->lockForUpdate()
                ->findOrFail($listing->id);
            $before = $this->listingValues($listing);

            if (in_array($listing->status, ['cancelled', 'completed'], true)
                && isset($validated['status'])
                && $validated['status'] !== $listing->status) {
                throw ValidationException::withMessages([
                    'status' => ['A cancelled or completed listing cannot be reopened.'],
                ]);
            }

            if ($listing->hasAwardedOffer()
                && (isset($validated['asking_price_per_kg']) || isset($validated['status']))) {
                throw ValidationException::withMessages([
                    'status' => ['Resolve the active deal before changing the price or status of this listing.'],
                ]);
            }

            if (($validated['status'] ?? null) === 'cancelled') {
                $listing = $composition->cancel($listing, (int) $listing->stock?->cycle?->farmer_id);
            } else {
                $listing->update($validated);
                $listing->refresh();
            }

            $after = $this->listingValues($listing);
            if ($before !== $after) {
                $action = $after['status'] === 'cancelled' && $before['status'] !== 'cancelled'
                    ? 'listing_cancelled'
                    : 'listing_updated';
                $this->recordEdit($request, 'listing', $listing->id, $action, $before, $after, $reason);
            }

            return $listing;
        });

        return response()->json($listing->load([
            'stock.cycle.crop',
            'stock.cycle.farmer',
            'components.stock.cycle.crop',
        ]));
    }

    public function rejectOffer(Request $request, Offer $offer): JsonResponse
    {
        $validated = $request->validate([
            'reason' => 'required|string|min:3|max:2000',
        ]);
        $reason = trim($validated['reason']);
        $this->ensureReason($reason);

        $offer = DB::transaction(function () use ($offer, $reason, $request) {
            $listing = Listing::lockForUpdate()->findOrFail($offer->listing_id);
            $offer = $listing->offers()->lockForUpdate()->findOrFail($offer->id);
            abort_if(
                $offer->status !== Offer::PENDING || $listing->hasAwardedOffer(),
                409,
                'Only an open pending offer can be rejected.',
            );

            $before = ['status' => $offer->status];
            $offer->update(['status' => 'rejected']);
            $this->recordEdit(
                $request,
                'offer',
                $offer->id,
                'offer_rejected',
                $before,
                ['status' => $offer->status],
                $reason,
            );

            return $offer;
        });

        return response()->json($offer->load([
            'buyer',
            'listing.stock.cycle.crop',
            'listing.stock.cycle.farmer',
        ]));
    }

    public function updateDealTerms(Request $request, Deal $deal): JsonResponse
    {
        $validated = $request->validate([
            'delivery_date' => 'sometimes|nullable|date',
            'due_date' => 'sometimes|nullable|date',
            'payment_terms' => 'sometimes|nullable|string|max:2000',
            'reason' => 'required|string|min:3|max:2000',
        ]);
        $reason = trim($validated['reason']);
        $this->ensureReason($reason);
        unset($validated['reason']);
        $this->ensureChangesProvided($validated);

        $deal = DB::transaction(function () use ($deal, $validated, $reason, $request) {
            $deal = Deal::lockForUpdate()->findOrFail($deal->id);
            abort_if(
                in_array($deal->status, ['completed', 'cancelled', 'returned'], true),
                409,
                'The terms of a closed deal cannot be changed.',
            );

            $before = $this->dealTermValues($deal);
            $deal->update($validated);
            $after = $this->dealTermValues($deal->fresh());

            if ($before !== $after) {
                $this->recordEdit($request, 'deal', $deal->id, 'deal_terms_updated', $before, $after, $reason);
            }

            return $deal->fresh();
        });

        $deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.crop',
            'offer.listing.stock.cycle.farmer',
        ]);
        $data = $deal->toArray();
        $data['delivery_date'] = $deal->delivery_date?->toDateString();
        $data['due_date'] = $deal->due_date?->toDateString();

        return response()->json($data);
    }

    private function ensureChangesProvided(array $changes): void
    {
        if ($changes === []) {
            throw ValidationException::withMessages([
                'changes' => ['Choose at least one field to update.'],
            ]);
        }
    }

    private function ensureReason(string $reason): void
    {
        if (mb_strlen($reason) < 3) {
            throw ValidationException::withMessages([
                'reason' => ['Enter a reason of at least three characters for every admin marketplace change.'],
            ]);
        }
    }

    private function listingValues(Listing $listing): array
    {
        return [
            'asking_price_per_kg' => $listing->asking_price_per_kg,
            'is_transportation_avail' => (bool) $listing->is_transportation_avail,
            'status' => $listing->status,
        ];
    }

    private function dealTermValues(Deal $deal): array
    {
        return [
            'delivery_date' => $deal->delivery_date?->toDateString(),
            'due_date' => $deal->due_date?->toDateString(),
            'payment_terms' => $deal->payment_terms,
        ];
    }

    private function recordEdit(
        Request $request,
        string $targetType,
        int $targetId,
        string $action,
        array $before,
        array $after,
        string $reason,
    ): void {
        $editor = $request->user();
        AdminMarketplaceEdit::create([
            'target_type' => $targetType,
            'target_id' => $targetId,
            'action' => $action,
            'old_values' => $before,
            'new_values' => $after,
            'reason' => $reason,
            'edited_by' => $editor->id,
            'editor_name' => trim($editor->first_name.' '.$editor->last_name),
        ]);
    }
}
