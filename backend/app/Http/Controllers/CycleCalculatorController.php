<?php

namespace App\Http\Controllers;

use App\Models\CycleCalculator;
use Illuminate\Http\Request;

class CycleCalculatorController extends Controller
{
    public function index() { return response()->json(CycleCalculator::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'desired_profit' => 'required|numeric',
            'expected_yield_kg' => 'nullable|numeric',
            'target_selling_price_per_kg' => 'nullable|numeric',
            'projected_roi_percentage' => 'nullable|numeric'
        ]);
        return response()->json(CycleCalculator::create($validated), 201);
    }
    public function show(CycleCalculator $cycleCalculator) { return response()->json($cycleCalculator); }
    public function update(Request $request, CycleCalculator $cycleCalculator) { $cycleCalculator->update($request->all()); return response()->json($cycleCalculator); }
    public function destroy(CycleCalculator $cycleCalculator) { $cycleCalculator->delete(); return response()->json(null, 204); }
}

?>