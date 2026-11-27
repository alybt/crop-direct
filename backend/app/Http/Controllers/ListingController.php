<?php

namespace App\Http\Controllers;

use App\Models\Listing;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ListingController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Listing::with(['stock.cycle.crop', 'stock.cycle.crops', 'stock.cycle.farmer']);

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('stock_id')) {
            $query->where('stock_id', $request->stock_id);
        }

        if ($request->has('is_transportation_avail')) {
            $query->where('is_transportation_avail', $request->boolean('is_transportation_avail'));
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page)
                ->through(fn (Listing $listing) => $listing->hideFinancialsFor($request->user('sanctum'))));
        }

        return response()->json($query->get()->each(fn (Listing $listing) => $listing->hideFinancialsFor($request->user('sanctum'))));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'stock_id' => 'required|exists:stocks,id',
            'quantity_kg' => 'required|numeric|min:0.01',
            'asking_price_per_kg' => 'required|numeric|min:0',
            'is_transportation_avail' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
        ]);

        $listing = Listing::create($validated);

        return response()->json($listing->load('stock'), 201);
    }

    public function show(Request $request, Listing $listing): JsonResponse
    {
        $listing->load(['stock.cycle.crop', 'stock.cycle.crops', 'stock.cycle.farmer']);
        $listing->hideFinancialsFor($request->user('sanctum'));
        $listing->setAttribute('bidding_closed', $listing->hasAwardedOffer());

        return response()->json($listing);
    }

    public function update(Request $request, Listing $listing): JsonResponse
    {
        if ($request->has('stock_id') && (string) $request->input('stock_id') !== (string) $listing->stock_id) {
            abort_unless($request->user('sanctum')?->role === 'admin', 403);
        }

        $validated = $request->validate([
            'stock_id' => 'sometimes|required|exists:stocks,id',
            'quantity_kg' => 'sometimes|required|numeric|min:0.01',
            'asking_price_per_kg' => 'sometimes|required|numeric|min:0',
            'is_transportation_avail' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
        ]);

        $listing->update($validated);

        return response()->json($listing->load('stock'));
    }

    public function destroy(Listing $listing): JsonResponse
    {
        try {
            $listing->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete listing because offers reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }
}
