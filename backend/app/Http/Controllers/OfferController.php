<?php

namespace App\Http\Controllers;

use App\Models\Listing;
use App\Models\Offer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class OfferController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Offer::forParticipant($user)->with([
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
        $buyer = $request->user();
        abort_unless($buyer->activeRole() === 'buyer', 403, 'Only buyer accounts can submit offers.');
        abort_unless(
            $buyer->isApproved(),
            403,
            'Your buyer account is pending approval. You can browse listings now, and bidding unlocks once approved.',
        );

        $validated = $request->validate([
            'listing_id' => 'required|exists:listings,id',
            'offered_price_per_kg' => 'required|numeric|min:0',
            'valid_until' => 'nullable|date',
            'status' => 'sometimes|in:pending',
        ]);

        $offer = DB::transaction(function () use ($buyer, $validated) {
            $listing = Listing::lockForUpdate()->findOrFail($validated['listing_id']);
            abort_unless($listing->stock?->cycle, 409, 'Bidding is closed for this listing.');
            abort_if($listing->stock?->cycle?->farmer_id === $buyer->id, 403, 'You cannot bid on your own listing.');
            abort_if(
                $this->hasActiveOffer($buyer->id, $listing->id),
                422,
                'You already have an active offer on this lot. Update or withdraw it before bidding again.',
            );
            abort_if(
                ($listing->status ?? 'available') !== 'available' || $listing->hasAwardedOffer(),
                409,
                'Bidding is closed for this listing.',
            );

            return $listing->offers()->create([
                ...$validated,
                'buyer_id' => $buyer->id,
                'status' => Offer::PENDING,
                'verification' => $buyer->verification,
            ]);
        });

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
        abort_unless(Offer::forParticipant($request->user())->whereKey($offer->id)->exists(), 404);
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
        $user = $request->user();
        abort_unless($user->activeRole() === 'buyer' || $user->actingAsSeller(), 403);
        if ($user->activeRole() === 'buyer') {
            abort_unless(
                $user->isApproved(),
                403,
                'Your buyer account must be approved before you can modify offers.',
            );
        }
        abort_unless(Offer::visibleTo($user)->whereKey($offer->id)->exists(), 404);

        $validated = $user->actingAsSeller()
            ? $request->validate(['status' => 'required|in:rejected'])
            : $request->validate([
                'offered_price_per_kg' => 'sometimes|required|numeric|min:0',
                'valid_until' => 'nullable|date',
                'status' => 'sometimes|in:pending,withdrawn',
            ]);

        $offer = DB::transaction(function () use ($offer, $user, $validated) {
            $listing = Listing::lockForUpdate()->findOrFail($offer->listing_id);
            $current = $listing->offers()->visibleTo($user)->findOrFail($offer->id);
            abort_if($current->status !== Offer::PENDING || $listing->hasAwardedOffer(), 409, 'This offer is no longer open.');
            $current->update($validated);

            return $current;
        });

        $offer->load([
            'buyer',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));

        return response()->json($offer);
    }

    public function destroy(Request $request, Offer $offer): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->activeRole() === 'buyer', 403);
        abort_unless(Offer::visibleTo($user)->whereKey($offer->id)->exists(), 404);

        DB::transaction(function () use ($offer, $user) {
            $listing = Listing::lockForUpdate()->findOrFail($offer->listing_id);
            $current = $listing->offers()->visibleTo($user)->findOrFail($offer->id);
            abort_if($current->status !== Offer::PENDING || $listing->hasAwardedOffer(), 409, 'This offer is no longer open.');
            $current->delete();
        });

        return response()->json(null, 204);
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
