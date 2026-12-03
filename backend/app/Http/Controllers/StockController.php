<?php

namespace App\Http\Controllers;

use App\Models\Stock;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\BranchAccess;

class StockController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Stock::with(['cycle.crop', 'cycle.farmer']);
        BranchAccess::scopeCycleRelation($query, $request, 'cycle');

        if ($request->filled('cycle_id')) {
            $query->where('cycle_id', $request->cycle_id);
        }

        if ($request->filled('quality_grade')) {
            $query->where('quality_grade', $request->quality_grade);
        }

        if ($request->boolean('available_only')) {
            $query->where('quantity_remaining_kg', '>', 0);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'quantity_harvested_kg' => 'required|numeric|min:0',
            'quantity_remaining_kg' => 'nullable|numeric|min:0',
            'quality_grade' => 'nullable|string|max:50',
        ]);

        if (!isset($validated['quantity_remaining_kg'])) {
            $validated['quantity_remaining_kg'] = $validated['quantity_harvested_kg'];
        }

        abort_if((float) $validated['quantity_remaining_kg'] > (float) $validated['quantity_harvested_kg'],
            422, 'Available stock cannot exceed actual harvested quantity.');
        $stock = Stock::create($validated);

        return response()->json($stock->load('cycle'), 201);
    }

    public function show(Stock $stock): JsonResponse
    {
        return response()->json($stock->load(['cycle.crop', 'cycle.farmer', 'listings', 'localBuys']));
    }

    public function update(Request $request, Stock $stock): JsonResponse
    {
        if ($request->has('cycle_id') && (string) $request->input('cycle_id') !== (string) $stock->cycle_id) {
            abort_unless($request->user('sanctum')?->role === 'admin', 403);
        }

        $validated = $request->validate([
            'cycle_id' => 'sometimes|required|exists:cycles,id',
            'quantity_harvested_kg' => 'sometimes|required|numeric|min:0',
            'quantity_remaining_kg' => 'nullable|numeric|min:0',
            'quality_grade' => 'nullable|string|max:50',
        ]);

        $stock = DB::transaction(function () use ($stock, $validated) {
            $stock = Stock::query()->lockForUpdate()->findOrFail($stock->id);
            $harvested = (float) ($validated['quantity_harvested_kg'] ?? $stock->quantity_harvested_kg);
            $remaining = (float) ($validated['quantity_remaining_kg'] ?? $stock->quantity_remaining_kg);
            $committed = max(0, (float) $stock->quantity_harvested_kg - (float) $stock->quantity_remaining_kg);
            abort_if(round($remaining + $committed, 2) > round($harvested, 2),
                422, 'The correction would make committed inventory available again.');
            $stock->update($validated);

            return $stock;
        }, 3);

        return response()->json($stock->load('cycle'));
    }

    public function destroy(Stock $stock): JsonResponse
    {
        try {
            $stock->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete stock because listings or local buys reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }
}
