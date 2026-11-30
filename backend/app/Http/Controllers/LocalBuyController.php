<?php

namespace App\Http\Controllers;

use App\Models\LocalBuy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LocalBuyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = LocalBuy::with(['stock.cycle.crop']);
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('stock.cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('stock_id')) {
            $query->where('stock_id', $request->stock_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'stock_id' => 'required|exists:stocks,id',
            'quantity' => 'required|numeric|min:0.01',
            'price_per_kg' => 'required|numeric|min:0',
        ]);

        $localBuy = LocalBuy::create($validated);

        return response()->json($localBuy->load('stock'), 201);
    }

    public function show(LocalBuy $localBuy): JsonResponse
    {
        return response()->json($localBuy->load(['stock.cycle.crop', 'payments']));
    }

    public function update(Request $request, LocalBuy $localBuy): JsonResponse
    {
        $validated = $request->validate([
            'stock_id' => 'sometimes|required|exists:stocks,id',
            'quantity' => 'sometimes|required|numeric|min:0.01',
            'price_per_kg' => 'sometimes|required|numeric|min:0',
        ]);

        $localBuy->update($validated);

        return response()->json($localBuy->load('stock'));
    }

    public function destroy(LocalBuy $localBuy): JsonResponse
    {
        $localBuy->delete();

        return response()->json(null, 204);
    }
}
