<?php

namespace App\Http\Controllers;

use App\Models\Offer;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;

class OfferController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Offer::with([
            'buyer',
            'listing.stock.cycle.crop',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,status',
        ]);

        if ($request->filled('buyer_id')) {
            $query->where('buyer_id', $request->buyer_id);
        }

        if ($request->filled('listing_id')) {
            $query->where('listing_id', $request->listing_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            $offers = $query->paginate((int) $request->per_page);
            $this->exposeListingPuhunan($offers, $request);

            return response()->json($offers);
        }

        $offers = $query->get();
        $this->exposeListingPuhunan($offers, $request);

        return response()->json($offers);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'buyer_id' => 'required|exists:users,id',
            'listing_id' => 'required|exists:listings,id',
            'offered_price_per_kg' => 'required|numeric|min:0',
            'valid_until' => 'nullable|date',
            'password' => 'nullable|string|max:255',
            'role' => 'nullable|in:admin,manager,buyer',
            'status' => 'nullable|string|max:50',
            'verification' => 'nullable|string|max:50',
        ]);

        if ($this->hasActiveOffer($validated['buyer_id'], $validated['listing_id'])) {
            return response()->json([
                'message' => 'You already have an active offer on this lot. Update or withdraw it before bidding again.',
            ], 422);
        }

        $offer = Offer::create($validated);

        $offer->load([
            'buyer',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));

        return response()->json($offer, 201);
    }

    public function show(Request $request, Offer $offer): JsonResponse
    {
        $offer->load([
            'buyer',
            'listing.stock.cycle.crop',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));

        return response()->json($offer);
    }

    public function update(Request $request, Offer $offer): JsonResponse
    {
        $validated = $request->validate([
            'buyer_id' => 'sometimes|required|exists:users,id',
            'listing_id' => 'sometimes|required|exists:listings,id',
            'offered_price_per_kg' => 'sometimes|required|numeric|min:0',
            'valid_until' => 'nullable|date',
            'password' => 'nullable|string|max:255',
            'role' => 'nullable|in:admin,manager,buyer',
            'status' => 'nullable|string|max:50',
            'verification' => 'nullable|string|max:50',
        ]);

        $offer->update($validated);

        $offer->load([
            'buyer',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));

        return response()->json($offer);
    }

    public function destroy(Offer $offer): JsonResponse
    {
        try {
            $offer->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete offer because active deals reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    /**
     * A buyer may bid again after a rejected, withdrawn, expired or cancelled
     * offer, or after the deal from an accepted offer was cancelled or the lot
     * was returned. Pending offers and offers with an active deal still block
     * a duplicate bid.
     */
    private function hasActiveOffer(int $buyerId, int $listingId): bool
    {
        return Offer::where('buyer_id', $buyerId)
            ->where('listing_id', $listingId)
            ->with('deals:id,offer_id,status')
            ->get()
            ->contains(function (Offer $offer) {
                $status = strtolower((string) $offer->status);

                if ($status === 'pending') {
                    return true;
                }

                if ($status !== 'accepted') {
                    return false;
                }

                $deals = $offer->deals;

                if ($deals->isEmpty()) {
                    return true;
                }

                return $deals->contains(
                    fn ($deal) => ! in_array(strtolower((string) $deal->status), ['cancelled', 'returned'], true)
                );
            });
    }

    private function exposeListingPuhunan($offers, Request $request): void
    {
        $items = $offers instanceof LengthAwarePaginator ? $offers->getCollection() : $offers;
        $items->each(fn (Offer $offer) => $offer->listing?->exposePuhunanTo($request->user('sanctum')));
    }
}
