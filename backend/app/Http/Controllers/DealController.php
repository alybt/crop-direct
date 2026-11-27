<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\Listing;
use App\Models\Offer;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DealController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Deal::with(['offer.buyer', 'offer.listing.stock.cycle.crop'])
            ->whereHas('offer', fn ($offer) => $offer->forParticipant($request->user()));

        if ($request->filled('offer_id')) {
            $query->where('offer_id', $request->offer_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            $page = $query->paginate((int) $request->per_page);
            $page->getCollection()->each(fn (Deal $deal) => $deal->offer?->hideFinancialsFor($request->user()));
            return response()->json($page);
        }

        return response()->json($query->get()->each(fn (Deal $deal) => $deal->offer?->hideFinancialsFor($request->user())));
    }

    public function store(Request $request): JsonResponse
    {
        $seller = $request->user();
        abort_unless($seller->actingAsSeller(), 403);

        $validated = $request->validate([
            'offer_id' => 'required|exists:offers,id',
            'delivery_date' => 'nullable|date',
        ]);

        $candidate = Offer::visibleTo($seller)->findOrFail($validated['offer_id']);
        $deal = DB::transaction(function () use ($seller, $candidate, $validated) {
            // Each listing is one bidding round. Serialize awards and bid changes on its row.
            $listing = Listing::lockForUpdate()->findOrFail($candidate->listing_id);
            $offer = $listing->offers()->visibleTo($seller)->findOrFail($candidate->id);
            abort_if($offer->buyer_id === $seller->id, 403, 'You cannot award your own offer.');
            $now = now();
            abort_if(
                ($listing->status ?? 'available') !== 'available' || $listing->hasAwardedOffer(),
                409,
                'Bidding is closed for this listing.',
            );
            abort_unless(
                $listing->offers()->pendingAt($now)->whereKey($offer->id)->exists(),
                409,
                'This offer is no longer eligible to be awarded.',
            );

            $deal = $offer->deals()->create([
                'agreed_price_per_kg' => $offer->offered_price_per_kg,
                'agree_price_per_kg' => $offer->offered_price_per_kg,
                'delivery_date' => $validated['delivery_date'] ?? null,
                'status' => 'pending_downpayment',
            ]);
            $offer->update(['status' => Offer::AWARDED]);
            $listing->offers()->pendingAt($now)->update(['status' => Offer::LOST]);

            return $deal->setRelation('offer', $offer);
        }, 3);

        return response()->json($deal, 201);
    }

    public function show(Request $request, Deal $deal): JsonResponse
    {
        abort_unless($deal->offer()->forParticipant($request->user())->exists(), 404);
        $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
                'adjustments',
                'dealInspections',
                'payments'
            ]);
        $deal->offer?->hideFinancialsFor($request->user());

        return response()->json($deal);
    }

    public function update(Request $request, Deal $deal): JsonResponse
    {
        $this->requireDealAccess($request, $deal);
        $validated = $request->validate([
            'offer_id' => 'prohibited',
            'agreed_price_per_kg' => 'nullable|numeric|min:0',
            'agree_price_per_kg' => 'nullable|numeric|min:0',
            'delivery_date' => 'nullable|date',
            'status' => 'nullable|string|max:50',
        ]);

        $deal->update($validated);

        return response()->json($deal->load('offer'));
    }

    public function destroy(Request $request, Deal $deal): JsonResponse
    {
        $this->requireDealAccess($request, $deal);
        abort_unless($request->user()->actingAsSeller() || $request->user()->activeRole() === 'admin', 403);
        try {
            $deal->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete deal because inspections or adjustments reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    private function requireDealAccess(Request $request, Deal $deal): void
    {
        abort_unless($deal->offer()->visibleTo($request->user())->exists(), 404);
    }
}
