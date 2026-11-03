<?php

namespace App\Http\Controllers;

use App\Models\Offer;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OfferController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Offer::with(['buyer', 'listing.stock.cycle.crop']);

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
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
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

        $offer = Offer::create($validated);

        return response()->json($offer->load(['buyer', 'listing']), 201);
    }

    public function show(Offer $offer): JsonResponse
    {
        return response()->json($offer->load(['buyer', 'listing.stock.cycle.crop', 'deals']));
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

        return response()->json($offer->load(['buyer', 'listing']));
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
}
