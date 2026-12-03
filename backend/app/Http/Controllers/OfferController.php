<?php

namespace App\Http\Controllers;

use App\Models\Offer;
use App\Models\Listing;
use App\Models\Branch;
use Illuminate\Http\JsonResponse;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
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
        abort_unless($buyer->activeRole() === 'buyer', 403);

        $validated = $request->validate([
            'listing_id' => 'required|exists:listings,id',
            'offered_price_per_kg' => 'required|numeric|decimal:0,2|min:0|max:99999999.99',
            'valid_until' => 'nullable|date',
            'status' => 'sometimes|in:pending',
        ]);

        $offer = DB::transaction(function () use ($buyer, $validated) {
            $listing = Listing::lockForUpdate()->findOrFail($validated['listing_id']);
            abort_unless($listing->stock?->cycle, 409, 'Bidding is closed for this listing.');
            $cycle = $listing->stock->cycle;
            $branchId = $cycle->branch_id ?? $cycle->farmPlanting?->branch_id;
            $selfDealing = $branchId && Branch::query()->whereKey($branchId)
                ->where(fn ($branch) => $branch->where('owner_id', $buyer->id)->orWhere('manager_id', $buyer->id))->exists();
            abort_if($cycle->farmer_id === $buyer->id || $selfDealing, 403, 'You cannot bid on your own listing.');
            abort_if($this->hasActiveOffer($buyer->id, $listing->id), 422,
                'You already have an active offer on this lot. Update or withdraw it before bidding again.');
            abort_if(($listing->status ?? 'available') !== 'available' || $listing->hasAwardedOffer(), 409, 'Bidding is closed for this listing.');

            $this->validateMinimum($listing, $validated['offered_price_per_kg']);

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
        abort_unless($offer->buyer_id === $request->user()->id || $offer->listing?->visibleToSeller($request->user()), 404);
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
        abort_unless($user->activeRole() === 'buyer' || $offer->listing?->visibleToSeller($user), 403);
        abort_unless(Offer::visibleTo($user)->whereKey($offer->id)->exists(), 404);

        $validated = $user->activeRole() !== 'buyer'
            ? $request->validate(['status' => 'required|in:rejected'])
            : $request->validate([
                'offered_price_per_kg' => 'sometimes|required|numeric|decimal:0,2|min:0|max:99999999.99',
                'valid_until' => 'nullable|date',
                'status' => 'sometimes|in:pending,withdrawn',
            ]);

        $offer = DB::transaction(function () use ($offer, $user, $validated) {
            $listing = Listing::lockForUpdate()->findOrFail($offer->listing_id);
            $current = $listing->offers()->visibleTo($user)->findOrFail($offer->id);
            abort_if($current->status !== Offer::PENDING || $listing->hasAwardedOffer(), 409, 'This offer is no longer open.');
            if (array_key_exists('offered_price_per_kg', $validated)) {
                $this->validateMinimum($listing, $validated['offered_price_per_kg']);
            }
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
    private function validateMinimum(Listing $listing, float|string $price): void
    {
        if ($listing->minimum_bid_per_kg !== null && round((float) $price, 2) < (float) $listing->minimum_bid_per_kg) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'offered_price_per_kg' => ['Enter an offer at or above the confirmed minimum price.'],
            ]);
        }
    }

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
