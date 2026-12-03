<?php

namespace App\Http\Controllers;

use App\Models\Listing;
use App\Models\Stock;
use App\Services\ListingCompositionService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ListingController extends Controller
{
    public function __construct(private ListingCompositionService $composition) {}

    public function index(Request $request): JsonResponse
    {
        $query = Listing::with([
            'stock.cycle.crop',
            'stock.cycle.crops',
            'stock.cycle.farmer',
            'stock.cycle.farmPlanting:id,branch_id,business_id',
            'yieldLog:id,planting_id,cycle_id',
            'yieldLog.planting:id,branch_id,business_id',
            'yieldLog.cycle:id,crop_id,farmer_id,farm_planting_id',
            'yieldLog.cycle.crop',
            'yieldLog.cycle.crops',
            'yieldLog.cycle.farmer',
            'components.stock.cycle.crop',
            'components.stock.cycle.crops',
        ]);

        if ($request->filled('status')) {
            $query->where('status', $request->status);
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

        $listing = $this->composition->create(
            (int) $request->user()->id,
            $components,
            $validated,
        );
        $listing->exposePuhunanTo($request->user('sanctum'));

        return response()->json($listing->load('stock'), 201);
    }

    public function show(Request $request, Listing $listing): JsonResponse
    {
        $viewer = $request->user('sanctum') ?? $request->user();
        $listing->load([
            'stock.cycle.crop',
            'stock.cycle.crops',
            'stock.cycle.farmer',
            'components.stock.cycle.crop',
            'components.stock.cycle.crops',
            'offers.buyer',
        ]);
        $listing->setAttribute('bidding_closed', $listing->hasAwardedOffer());

        $isOwner = $viewer && (int) $viewer->id === (int) $listing->stock?->cycle?->farmer_id;
        if (! $viewer || ($viewer->role !== 'admin' && ! $isOwner)) {
            $listing->unsetRelation('offers');
        }

        $listing->stock?->cycle?->hideFinancialsFor($viewer);
        $listing->exposePuhunanTo($viewer);

        return response()->json($listing);
    }

    public function update(Request $request, Listing $listing): JsonResponse
    {
        $this->assertOwner($request, $listing);

        $validated = $request->validate([
            'stock_id' => 'sometimes|required|integer|min:1|exists:stocks,id',
            'quantity_kg' => 'sometimes|required|numeric|min:0.01',
            'asking_price_per_kg' => 'sometimes|required|numeric|min:0',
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
        $listing->loadMissing('stock.cycle');
        $user = $request->user();
        if (! $user || ($user->role !== 'admin' && (int) $listing->stock?->cycle?->farmer_id !== (int) $user->id)) {
            abort(404);
        }
    }
}
