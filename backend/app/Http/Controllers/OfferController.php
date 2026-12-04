<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Listing;
use App\Models\Offer;
use App\Services\OfferMatchmakerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OfferController extends Controller
{
    public function __construct(private OfferMatchmakerService $matchmaker) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = ($user->activeRole() === 'buyer' ? Offer::visibleTo($user) : Offer::forParticipant($user))->with([
            'buyer',
            'listing.stock.cycle.crop',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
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
            $this->matchmaker->attachToOffers($offers->getCollection(), $user);

            return response()->json($offers);
        }

        $offers = $query->get();
        $this->exposeListingPuhunan($offers, $request);
        $this->matchmaker->attachToOffers($offers, $user);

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
            'offered_price_per_kg' => 'required|numeric|decimal:0,2|min:0|max:99999999.99',
            'requested_quantity_kg' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:99999999.99',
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
            if (array_key_exists('requested_quantity_kg', $validated) && $validated['requested_quantity_kg'] !== null) {
                $this->validateRequestedQuantity($listing, $validated['requested_quantity_kg']);
            }

            return $listing->offers()->create([
                'offered_price_per_kg' => $validated['offered_price_per_kg'],
                'requested_quantity_kg' => $validated['requested_quantity_kg'] ?? null,
                'valid_until' => $validated['valid_until'] ?? null,
                'buyer_id' => $buyer->id,
                'status' => Offer::PENDING,
                'verification' => $buyer->verification,
            ]);
        });

        $offer->load([
            'buyer',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));
        $this->matchmaker->attachToOffers([$offer], $buyer);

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
            'deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));
        $this->matchmaker->attachToOffers([$offer], $request->user());

        return response()->json($offer);
    }

    public function update(Request $request, Offer $offer): JsonResponse
    {
        $user = $request->user();
        $canManageAsSeller = (bool) $offer->listing?->visibleToSeller($user);
        $isBuyerActor = $user->activeRole() === 'buyer';

        abort_unless($isBuyerActor || $canManageAsSeller, 403);
        if ($isBuyerActor) {
            abort_unless(
                $user->isApproved(),
                403,
                'Your buyer account must be approved before you can modify offers.',
            );
        }
        abort_unless(Offer::visibleTo($user)->whereKey($offer->id)->exists(), 404);

        $validated = ! $isBuyerActor
            ? $request->validate(['status' => 'required|in:rejected'])
            : $request->validate([
                'offered_price_per_kg' => 'sometimes|required|numeric|decimal:0,2|min:0|max:99999999.99',
                'requested_quantity_kg' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:99999999.99',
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
            if (array_key_exists('requested_quantity_kg', $validated) && $validated['requested_quantity_kg'] !== null) {
                $this->validateRequestedQuantity($listing, $validated['requested_quantity_kg']);
            }
            $current->update($validated);

            return $current;
        });

        $offer->load([
            'buyer',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));
        $this->matchmaker->attachToOffers([$offer], $user);

        return response()->json($offer);
    }

    public function updateMatchmakerExpenses(Request $request, Offer $offer): JsonResponse
    {
        $user = $request->user();
        abort_unless($offer->listing?->visibleToSeller($user), 403, 'You do not have selling permission for this listing.');

        $validated = $request->validate([
            'estimated_transport_cost' => 'sometimes|nullable|numeric|decimal:0,2|min:0|max:99999999.99',
            'applicable_discount_amount' => 'sometimes|nullable|numeric|decimal:0,2|min:0|max:99999999.99',
            'other_selling_expenses' => 'sometimes|nullable|numeric|decimal:0,2|min:0|max:99999999.99',
        ]);

        $offer = DB::transaction(function () use ($offer, $user, $validated) {
            $listing = Listing::lockForUpdate()->findOrFail($offer->listing_id);
            abort_unless($listing->visibleToSeller($user), 404);
            $current = $listing->offers()->findOrFail($offer->id);
            abort_if(($listing->status ?? 'available') !== 'available' || $listing->hasAwardedOffer(),
                409, 'This listing is already closed.');
            abort_if($current->status !== Offer::PENDING, 409, 'Only open pending offers can be evaluated.');

            $current->update($validated);

            return $current;
        });

        $offer->load([
            'buyer',
            'listing.stock.cycle.crop',
            'listing.stock.cycle.farmer',
            'listing.components.stock.cycle.crop',
            'deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
        ]);
        $offer->listing?->exposePuhunanTo($request->user('sanctum'));
        $this->matchmaker->attachToOffers([$offer], $user);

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
            throw ValidationException::withMessages([
                'offered_price_per_kg' => ['Enter an offer at or above the confirmed minimum price.'],
            ]);
        }
    }

    private function validateRequestedQuantity(Listing $listing, float|string $quantity): void
    {
        $requested = round((float) $quantity, 2);
        $available = round((float) ($listing->quantity_kg ?? 0), 2);
        if ($requested <= 0 || $requested > $available) {
            throw ValidationException::withMessages([
                'requested_quantity_kg' => ["Enter a quantity between 0.01 kg and {$available} kg."],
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