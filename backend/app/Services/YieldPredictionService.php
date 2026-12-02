<?php

namespace App\Services;

use App\Models\CropAgronomyProfile;
use App\Models\FarmPlanting;
use App\Models\YieldCalculationModel;

class YieldPredictionService
{
    /**
     * @param array<string,mixed> $overrides
     * @return array{predicted_yield_kg:float,calculation_inputs:array<string,mixed>,calculation_model_id:?int,model_code:?string}
     */
    public function predict(FarmPlanting $planting, array $overrides = []): array
    {
        $planting->loadMissing(['crop.calculationModel', 'crop.agronomyProfile', 'managementLevel']);
        $crop = $planting->crop;
        $profile = $crop?->agronomyProfile;
        $model = $crop?->calculationModel;

        $inputs = $this->buildInputs($planting, $profile, $overrides);
        $code = $model?->code ?? $this->inferModelCode($planting);
        $predicted = $this->compute($code, $inputs);

        return [
            'predicted_yield_kg' => round(max(0, $predicted), 3),
            'calculation_inputs' => $inputs + ['model_code' => $code],
            'calculation_model_id' => $model?->id ?? YieldCalculationModel::where('code', $code)->value('id'),
            'model_code' => $code,
        ];
    }

    /** @param array<string,mixed> $overrides */
    private function buildInputs(FarmPlanting $planting, ?CropAgronomyProfile $profile, array $overrides): array
    {
        $treeCount = (float) ($overrides['tree_count'] ?? $planting->current_alive_count ?: $planting->initial_planted_count ?: 0);
        $bearingCount = (float) ($overrides['bearing_count'] ?? $planting->bearing_count ?: $treeCount);
        $bearingRatio = $treeCount > 0 ? ($bearingCount / $treeCount) : (float) ($overrides['bearing_ratio'] ?? 1);
        $areaHa = (float) ($overrides['area_hectares'] ?? $planting->area_hectares ?? 0);
        $plantsPerHa = (float) ($overrides['plants_per_hectare'] ?? $profile?->plants_per_hectare ?? 0);
        $avgYieldPerPlant = (float) ($overrides['avg_yield_per_plant_kg'] ?? $overrides['avg_yield_per_tree_kg'] ?? $profile?->max_yield_kg_per_plant_year ?? $profile?->min_yield_kg_per_plant_year ?? 0);
        $expectedYieldPerHa = (float) ($overrides['expected_yield_kg_per_ha'] ?? $profile?->max_yield_kg_per_ha ?? $profile?->min_yield_kg_per_ha ?? 0);
        $managementMultiplier = (float) ($overrides['management_multiplier'] ?? $planting->management_multiplier ?? $planting->managementLevel?->multiplier ?? 1);
        $weatherMultiplier = (float) ($overrides['weather_multiplier'] ?? 1);
        $lossMultiplier = (float) ($overrides['loss_multiplier'] ?? 1);
        $expectedYieldKg = (float) ($overrides['expected_yield_kg'] ?? 0);

        return [
            'tree_count' => $treeCount,
            'bearing_count' => $bearingCount,
            'bearing_ratio' => round($bearingRatio, 4),
            'area_hectares' => $areaHa,
            'plants_per_hectare' => $plantsPerHa,
            'avg_yield_per_plant_kg' => $avgYieldPerPlant,
            'avg_yield_per_tree_kg' => $avgYieldPerPlant,
            'expected_yield_kg_per_ha' => $expectedYieldPerHa,
            'management_multiplier' => $managementMultiplier,
            'weather_multiplier' => $weatherMultiplier,
            'loss_multiplier' => $lossMultiplier,
            'expected_yield_kg' => $expectedYieldKg,
        ];
    }

    private function inferModelCode(FarmPlanting $planting): string
    {
        $type = $planting->crop?->crop_type;
        $harvest = $planting->crop?->harvest_model;
        return match (true) {
            in_array($type, ['tree', 'fruit'], true) => 'TREE_YIELD_V1',
            in_array($type, ['grain'], true) => 'ANNUAL_AREA_YIELD_V1',
            in_array($type, ['root', 'vegetable'], true) || $harvest === 'one-time' => 'CROP_AREA_YIELD_V1',
            default => 'GENERIC_YIELD_V1',
        };
    }

    /** @param array<string,mixed> $i */
    private function compute(string $code, array $i): float
    {
        $n = fn ($k) => (float) ($i[$k] ?? 0);
        return match ($code) {
            'TREE_YIELD_V1' => $n('tree_count') * $n('bearing_ratio') * $n('avg_yield_per_tree_kg') * $n('management_multiplier') * $n('weather_multiplier') * $n('loss_multiplier'),
            'ANNUAL_AREA_YIELD_V1' => $n('area_hectares') * $n('expected_yield_kg_per_ha') * $n('weather_multiplier') * $n('loss_multiplier'),
            'CROP_AREA_YIELD_V1' => $n('area_hectares') * $n('plants_per_hectare') * $n('avg_yield_per_plant_kg') * $n('weather_multiplier') * $n('loss_multiplier'),
            default => $n('expected_yield_kg') * $n('weather_multiplier') * $n('loss_multiplier'),
        };
    }
}
