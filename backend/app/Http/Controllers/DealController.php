<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DealController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Deal::with(['offer.buyer', 'offer.listing.stock.cycle.crop']);

        if ($request->filled('offer_id')) {
            $query->where('offer_id', $request->offer_id);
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
            'offer_id' => 'required|exists:offers,id',
            'agreed_price_per_kg' => 'nullable|numeric|min:0',
            'agree_price_per_kg' => 'nullable|numeric|min:0',
            'delivery_date' => 'nullable|date',
            'status' => 'nullable|string|max:50',
        ]);

        if (isset($validated['agreed_price_per_kg']) && !isset($validated['agree_price_per_kg'])) {
            $validated['agree_price_per_kg'] = $validated['agreed_price_per_kg'];
        }

        $deal = Deal::create($validated);

        return response()->json($deal->load('offer'), 201);
    }

    public function show(Deal $deal): JsonResponse
    {
        return response()->json(
            $deal->load([
                'offer.buyer',
                'offer.listing.stock.cycle.crop',
                'adjustments',
                'dealInspections',
                'payments'
            ])
        );
    }

    public function update(Request $request, Deal $deal): JsonResponse
    {
        $validated = $request->validate([
            'offer_id' => 'sometimes|required|exists:offers,id',
            'agreed_price_per_kg' => 'nullable|numeric|min:0',
            'agree_price_per_kg' => 'nullable|numeric|min:0',
            'delivery_date' => 'nullable|date',
            'status' => 'nullable|string|max:50',
        ]);

        $deal->update($validated);

        return response()->json($deal->load('offer'));
    }

    public function destroy(Deal $deal): JsonResponse
    {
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
}
