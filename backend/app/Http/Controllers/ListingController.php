<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Listing;
use App\Models\Stock;
use App\Services\ListingCompositionService;
use App\Services\OfferMatchmakerService;
use App\Support\BranchAccess;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ListingController extends Controller
{
    public function __construct(
        private ListingCompositionService $composition,
        private OfferMatchmakerService $matchmaker,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Listing::with([
            'forecastCycle:id,crop_id,branch_id,farmer_id',
            'forecastCycle.crop.variety',
            'forecastCycle.farmer:id,first_name,last_name,company_id',
            'forecastCycle.farmer.company:id,municipality,province,region',
            'stock.cycle.crop.variety',
            'stock.cycle.crops',
            'stock.cycle.farmer:id,first_name,middle_name,last_name,company_id,verification',
            'stock.cycle.farmer.company:id,municipality,province,region',
            'stock.cycle.farmPlanting:id,branch_id,business_id',
            'yieldLog:id,planting_id,cycle_id',
            'yieldLog.planting:id,branch_id,business_id',
            'yieldLog.cycle:id,crop_id,farmer_id,farm_planting_id',
            'yieldLog.cycle.crop',
            'yieldLog.cycle.crops',
            'yieldLog.cycle.farmer:id,first_name,last_name,company_id,verification',
            'yieldLog.cycle.farmer.company:id,municipality,province,region',
            'components.stock.cycle.crop',
            'components.stock.cycle.crops',
        ]);

        if ($request->filled('status')) {
            $query->where('status', $request->status);
            if ($request->status === 'available') {
                $query->whereDoesntHave('activeWinningOffers');
            }
        }

        if ($request->filled('stock_id')) {
            $stockId = (int) $request->stock_id;
            $query->where(function ($listings) use ($stockId) {
                $listings->where('stock_id', $stockId)
                    ->orWhereHas('components', fn ($components) => $components->where('stock_id', $stockId));
            });
        }

        if ($request->has('is_transportation_avail')) {
            $query->where('is_transportation_avail', $request->boolean('is_transportation_avail'));
        }

        if ($request->has('per_page')) {
            $listings = $query->paginate((int) $request->per_page);
            $listings->getCollection()->each(fn (Listing $listing) => $listing->exposePuhunanTo($request->user('sanctum')));

            return response()->json($listings);
        }

        $listings = $query->get();
        $listings->each(fn (Listing $listing) => $listing->exposePuhunanTo($request->user('sanctum')));

        return response()->json($listings);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'stock_id' => 'required_without:components|integer|min:1|exists:stocks,id',
            'quantity_kg' => 'required_without:components|numeric|min:0.01',
            'puhunan_per_kg' => 'sometimes|numeric|min:0',
            'components' => 'sometimes|required|array|min:1',
            'components.*.stock_id' => 'required|integer|min:1|distinct|exists:stocks,id',
            'components.*.quantity_kg' => 'required|numeric|min:0.01',
            'components.*.puhunan_per_kg' => 'required|numeric|min:0',
            'asking_price_per_kg' => 'required|numeric|min:0',
            'minimum_bid_per_kg' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:99999999.99',
            'is_transportation_avail' => 'nullable|boolean',
            'status' => 'nullable|in:available,active,paused',
        ]);

        $components = $validated['components'] ?? null;
        if ($components === null) {
            $stock = Stock::with('cycle')->findOrFail($validated['stock_id']);
            $components = [[
                'stock_id' => $stock->id,
                'quantity_kg' => $validated['quantity_kg'],
                'puhunan_per_kg' => $validated['puhunan_per_kg']
                    ?? $this->composition->estimatePuhunanPerKg($stock),
            ]];
        }

        $components = array_values($components);
        $primaryStock = Stock::with('cycle.farmPlanting')->findOrFail($components[0]['stock_id']);

        // Check for branch authorization from SellerWorkspace middleware
        $authorizedBranchId = $request->attributes->get('authorized_branch_id');
        $user = $request->user();

        if ($authorizedBranchId) {
            // Branch-assigned Manager or Business Owner: verify all stock components belong to authorized branch
            foreach ($components as $component) {
                $stock = Stock::with('cycle.farmPlanting')->findOrFail($component['stock_id']);
                $stockBranchId = $stock->cycle?->branch_id ?? $stock->cycle?->farmPlanting?->branch_id;
                abort_unless($stockBranchId === (int) $authorizedBranchId, 403, 'All stock components must belong to your authorized branch.');
            }

            $branch = Branch::findOrFail($authorizedBranchId);
            abort_unless(BranchAccess::canSell($user, $branch), 403, 'You do not have selling permission for this branch.');
            $branchId = (int) $authorizedBranchId;
        } else {
            // No branch authorization - legacy sellers cannot publish new listings
            abort(403, 'Complete branch onboarding and obtain selling permission before publishing new listings.');
        }

        $listing = $this->composition->create(
            (int) $user->id,
            $components,
            $validated,
            $branchId,
        );
        $listing->exposePuhunanTo($request->user('sanctum'));

        return response()->json($listing->load('stock'), 201);
    }

    public function show(Request $request, Listing $listing): JsonResponse
    {
        $viewer = $request->user('sanctum') ?? $request->user();
        $listing->load([
            'forecastCycle:id,crop_id,branch_id,farmer_id',
            'forecastCycle.crop.variety',
            'forecastCycle.farmer:id,first_name,last_name,company_id',
            'forecastCycle.farmer.company:id,municipality,province,region',
            'stock.cycle.crop.variety',
            'stock.cycle.crops',
            'stock.cycle.farmer:id,first_name,middle_name,last_name,company_id,verification',
            'stock.cycle.farmer.company:id,municipality,province,region',
            'components.stock.cycle.crop',
            'components.stock.cycle.crops',
            'offers.buyer',
        ]);
        $listing->setAttribute('bidding_closed', $listing->forecast_cycle_id !== null || $listing->hasAwardedOffer());
        $listing->setAttribute('can_manage_listing', $listing->visibleToSeller($viewer));

        $isOwner = $listing->visibleToSeller($viewer);
        if (! $viewer || ($viewer->role !== 'admin' && ! $isOwner)) {
            $listing->unsetRelation('offers');
        } else {
            $this->matchmaker->attachToListing($listing, $viewer);
        }

        $listing->exposePuhunanTo($viewer);

        return response()->json($listing);
    }

    public function matchmaker(Request $request, Listing $listing): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($viewer && ($viewer->role === 'admin' || $listing->visibleToSeller($viewer)), 404);

        $listing->load([
            'stock.cycle.expenses',
            'stock.cycle.stocks',
            'stock.cycle.calculator',
            'components.stock.cycle',
            'offers.buyer',
            'offers.deals:id,offer_id,awarded_quantity_kg,released_quantity_kg,estimated_net_profit,status',
        ]);
        $listing->exposePuhunanTo($viewer);
        $ranked = $this->matchmaker->rankForListing($listing, $listing->offers);

        $offers = $listing->offers
            ->sortBy(fn ($offer) => $ranked[$offer->id]['rank'] ?? PHP_INT_MAX)
            ->values()
            ->map(function ($offer) use ($ranked) {
                $offer->setAttribute('matchmaker', $ranked[$offer->id] ?? null);

                return $offer;
            });

        $recommended = collect($ranked)->firstWhere('is_recommended', true);
        $recommendedOfferId = $recommended
            ? array_search($recommended, $ranked, true)
            : null;

        return response()->json([
            'listing_id' => $listing->id,
            'listing_quantity_kg' => $listing->quantity_kg,
            'minimum_bid_per_kg' => $listing->minimum_bid_per_kg,
            'recommended_offer_id' => $recommendedOfferId !== false ? $recommendedOfferId : null,
            'offers' => $offers,
        ]);
    }

    public function update(Request $request, Listing $listing): JsonResponse
    {
        $this->assertOwner($request, $listing);
        abort_if($listing->forecast_cycle_id, 409, 'Use the harvest forecast action for this listing.');

        $validated = $request->validate([
            'stock_id' => 'sometimes|required|integer|min:1|exists:stocks,id',
            'quantity_kg' => 'sometimes|required|numeric|min:0.01',
            'asking_price_per_kg' => 'sometimes|required|numeric|min:0',
            'minimum_bid_per_kg' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:99999999.99',
            'is_transportation_avail' => 'nullable|boolean',
            'status' => 'nullable|in:available,active,paused,completed,cancelled',
        ]);

        if (($validated['status'] ?? null) === 'cancelled') {
            $listing->loadMissing('stock.cycle');

            return response()->json(
                $this->composition->cancel($listing, (int) $listing->stock->cycle->farmer_id)
            );
        }

        if (in_array($listing->status, ['cancelled', 'completed'], true)
            && isset($validated['status'])
            && $validated['status'] !== $listing->status) {
            return response()->json([
                'message' => 'A cancelled or completed listing cannot be reopened. Create a new listing instead.',
            ], 422);
        }

        if ($listing->components()->exists()
            && isset($validated['quantity_kg'])
            && (float) $validated['quantity_kg'] !== (float) $listing->quantity_kg) {
            return response()->json([
                'message' => 'The quantity of a composed listing is set by its source lots. Cancel it and create a new listing to change the mix.',
            ], 422);
        }

        if ($listing->components()->exists()
            && isset($validated['stock_id'])
            && (int) $validated['stock_id'] !== (int) $listing->stock_id) {
            return response()->json([
                'message' => 'The source lots of a composed listing cannot be changed.',
            ], 422);
        }

        $listing->update($validated);

        return response()->json(
            $listing->load([
                'stock.cycle',
                'stock.cycle.crops',
                'components.stock.cycle.crop',
                'components.stock.cycle.crops',
            ])->exposePuhunanTo($request->user('sanctum'))
        );
    }

    public function destroy(Listing $listing): JsonResponse
    {
        $this->assertOwner(request(), $listing);

        try {
            DB::transaction(function () use ($listing) {
                $listing->loadMissing('stock.cycle');
                if (in_array($listing->status ?? 'available', ['available', 'active', 'paused'], true)) {
                    $this->composition->cancel($listing, (int) $listing->stock->cycle->farmer_id);
                }
                $listing->delete();
            });

            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete listing because offers reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    private function assertOwner(Request $request, Listing $listing): void
    {
        $user = $request->user();
        abort_unless($user && $user->role !== 'admin' && $listing->visibleToSeller($user), 404);
    }
}
