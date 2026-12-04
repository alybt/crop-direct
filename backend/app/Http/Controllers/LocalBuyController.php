<?php

namespace App\Http\Controllers;

use App\Models\LocalBuy;
use App\Models\Stock;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\BranchAccess;

class LocalBuyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = LocalBuy::with(['stock.cycle.crop']);
        BranchAccess::scopeCycleRelation($query, $request, 'stock.cycle');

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
            'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:99999999.99',
            'price_per_kg' => 'required|numeric|min:0',
        ]);

        $localBuy = DB::transaction(function () use ($request, $validated) {
            $stock = Stock::with('cycle.farmPlanting')->findOrFail($validated['stock_id']);
            $branchId = $stock->cycle?->branch_id ?? $stock->cycle?->farmPlanting?->branch_id;
            abort_unless($branchId, 403, 'An authorized branch is required to record a sale.');
            BranchAccess::requireSeller($request->user(), (int) $branchId, lock: true);
            $stock = Stock::query()->lockForUpdate()->findOrFail($stock->id);
            $cycle = $stock->cycle;
            abort_unless((int) ($cycle?->branch_id ?? $cycle?->farmPlanting?->branch_id) === (int) $branchId, 404);
            $remaining = round((float) $stock->quantity_remaining_kg - (float) $validated['quantity'], 2);
            abort_if($remaining < 0, 422, 'The local sale exceeds available stock.');
            $stock->update(['quantity_remaining_kg' => $remaining]);

            return LocalBuy::create($validated);
        }, 3);

        return response()->json($localBuy->load('stock'), 201);
    }

    public function show(LocalBuy $localBuy): JsonResponse
    {
        return response()->json($localBuy->load(['stock.cycle.crop', 'payments']));
    }

    public function update(Request $request, LocalBuy $localBuy): JsonResponse
    {
        $validated = $request->validate([
            'stock_id' => 'prohibited',
            'quantity' => 'prohibited',
            'price_per_kg' => 'sometimes|required|numeric|min:0',
        ]);

        $localBuy->update($validated);

        return response()->json($localBuy->load('stock'));
    }

    public function destroy(LocalBuy $localBuy): JsonResponse
    {
        return response()->json(['message' => 'Recorded sales are retained for inventory history.'], 409);
    }
}
