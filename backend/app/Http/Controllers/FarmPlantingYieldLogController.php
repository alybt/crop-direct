<?php

namespace App\Http\Controllers;

use App\Models\FarmPlanting;
use App\Models\FarmPlantingYieldLog;
use App\Services\YieldPredictionService;
use Illuminate\Http\Request;

class FarmPlantingYieldLogController extends Controller
{
    public function index(FarmPlanting $farmPlanting)
    {
        $logs = $farmPlanting->yieldLogs()->with('calculationModel:id,code,name')->latest('id')->get();
        return response()->json(['data' => $logs]);
    }

    public function predict(Request $request, FarmPlanting $farmPlanting, YieldPredictionService $service)
    {
        $validated = $request->validate([
            'weather_multiplier' => ['nullable', 'numeric', 'min:0', 'max:2'],
            'loss_multiplier' => ['nullable', 'numeric', 'min:0', 'max:1'],
            'avg_yield_per_plant_kg' => ['nullable', 'numeric', 'min:0'],
            'expected_yield_kg_per_ha' => ['nullable', 'numeric', 'min:0'],
            'tree_count' => ['nullable', 'numeric', 'min:0'],
            'bearing_count' => ['nullable', 'numeric', 'min:0'],
            'area_hectares' => ['nullable', 'numeric', 'min:0'],
            'plants_per_hectare' => ['nullable', 'numeric', 'min:0'],
            'expected_yield_kg' => ['nullable', 'numeric', 'min:0'],
        ]);

        $result = $service->predict($farmPlanting, $validated);
        return response()->json(['data' => $result]);
    }

    public function store(Request $request, FarmPlanting $farmPlanting, YieldPredictionService $service)
    {
        $validated = $request->validate([
            'target_harvest_date' => ['nullable', 'date'],
            'weather_multiplier' => ['nullable', 'numeric', 'min:0', 'max:2'],
            'loss_multiplier' => ['nullable', 'numeric', 'min:0', 'max:1'],
            'avg_yield_per_plant_kg' => ['nullable', 'numeric', 'min:0'],
            'expected_yield_kg_per_ha' => ['nullable', 'numeric', 'min:0'],
            'tree_count' => ['nullable', 'numeric', 'min:0'],
            'bearing_count' => ['nullable', 'numeric', 'min:0'],
            'area_hectares' => ['nullable', 'numeric', 'min:0'],
            'plants_per_hectare' => ['nullable', 'numeric', 'min:0'],
            'expected_yield_kg' => ['nullable', 'numeric', 'min:0'],
            'actual_yield_kg' => ['nullable', 'numeric', 'min:0'],
            'quantity_harvested_kg' => ['nullable', 'numeric', 'min:0'],
            'quantity_remaining_kg' => ['nullable', 'numeric', 'min:0'],
            'quality_grade' => ['nullable', 'string', 'max:100'],
            'harvested_at' => ['nullable', 'date'],
        ]);

        $prediction = $service->predict($farmPlanting, $validated);
        $log = FarmPlantingYieldLog::create([
            'planting_id' => $farmPlanting->id,
            'cycle_id' => $farmPlanting->cycle_id,
            'calculation_model_id' => $prediction['calculation_model_id'],
            'target_harvest_date' => $validated['target_harvest_date'] ?? null,
            'weather_multiplier' => $validated['weather_multiplier'] ?? 1,
            'calculation_inputs' => $prediction['calculation_inputs'],
            'predicted_yield_kg' => $prediction['predicted_yield_kg'],
            'actual_yield_kg' => $validated['actual_yield_kg'] ?? null,
            'quantity_harvested_kg' => $validated['quantity_harvested_kg'] ?? null,
            'quantity_remaining_kg' => $validated['quantity_remaining_kg'] ?? null,
            'quality_grade' => $validated['quality_grade'] ?? null,
            'harvested_at' => $validated['harvested_at'] ?? null,
            'created_at' => now(),
        ]);

        return response()->json(['data' => $log->load('calculationModel:id,code,name')], 201);
    }
}
