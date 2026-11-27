<?php

namespace App\Http\Controllers;

use App\Models\CycleCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CycleCalculatorController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = CycleCalculator::with('cycle');
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('cycle_id')) {
            $query->where('cycle_id', $request->cycle_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id|unique:cycle_calculators,cycle_id',
            'desired_profit' => 'required|numeric|min:0',
            'expected_yield_kg' => 'nullable|numeric|min:0',
            'target_selling_price_per_kg' => 'nullable|numeric|min:0',
            'projected_roi_percentage' => 'nullable|numeric',
        ]);

        $calculator = CycleCalculator::create($validated);

        return response()->json($calculator->load('cycle'), 201);
    }

    public function show(CycleCalculator $cycleCalculator): JsonResponse
    {
        return response()->json($cycleCalculator->load('cycle'));
    }

    public function update(Request $request, CycleCalculator $cycleCalculator): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'sometimes|required|exists:cycles,id|unique:cycle_calculators,cycle_id,' . $cycleCalculator->id,
            'desired_profit' => 'sometimes|required|numeric|min:0',
            'expected_yield_kg' => 'nullable|numeric|min:0',
            'target_selling_price_per_kg' => 'nullable|numeric|min:0',
            'projected_roi_percentage' => 'nullable|numeric',
        ]);

        $cycleCalculator->update($validated);

        return response()->json($cycleCalculator->load('cycle'));
    }

    public function destroy(CycleCalculator $cycleCalculator): JsonResponse
    {
        $cycleCalculator->delete();

        return response()->json(null, 204);
    }
}
