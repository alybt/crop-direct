<?php

namespace App\Services;

use App\Models\CropAgronomyProfile;
use App\Models\CropVariety;
use App\Models\FarmPlanting;
use App\Models\YieldCalculationModel;
use Carbon\CarbonInterface;

class YieldPredictionService
{
    /**
     * @param array<string,mixed> $overrides
     * @return array{predicted_yield_kg:float,calculation_inputs:array<string,mixed>,calculation_model_id:?int,model_code:?string}
     */
    public function predict(FarmPlanting $planting, array $overrides = []): array
    {
        $planting->loadMissing(['crop.calculationModel', 'crop.agronomyProfile', 'crop.variety', 'managementLevel']);
        $crop = $planting->crop;
        $profile = $crop?->agronomyProfile;
        $model = $crop?->calculationModel;

        $code = $model?->code ?? $this->inferModelCode($planting);
        $formulaModel = $model ?? YieldCalculationModel::where('code', $code)->first();

        $inputs = $this->buildInputs($planting, $profile, $overrides, $formulaModel);
        $predicted = $this->compute($code, $inputs);

        return [
            'predicted_yield_kg' => round(max(0, $predicted), 3),
            'calculation_inputs' => $inputs + ['model_code' => $code],
            'calculation_model_id' => $formulaModel?->id,
            'model_code' => $code,
        ];
    }

    /** @param array<string,mixed> $overrides */
    private function buildInputs(
        FarmPlanting $planting,
        ?CropAgronomyProfile $profile,
        array $overrides,
        ?YieldCalculationModel $model,
    ): array {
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

        $variety = $planting->crop?->variety;
        $baseline = $this->baselineFor($model, $variety);
        $ageYears = $this->ageYears($planting, $overrides);
        $ageCurveValue = $this->lookupAgeCurve($baseline['age_yield_curve'] ?? [], $ageYears);

        $standardCanopy = (float) ($overrides['standard_canopy_diameter_m'] ?? $baseline['standard_canopy_m'] ?? 0);
        $avgCanopy = (float) ($overrides['avg_canopy_diameter_m'] ?? $planting->avg_canopy_diameter_m ?? 0);
        $avgHarvestWeight = (float) ($overrides['avg_harvest_weight_per_unit_kg'] ?? $baseline['avg_harvest_weight_per_unit_kg'] ?? $avgYieldPerPlant);
        $standardYieldPerHa = (float) ($overrides['standard_yield_kg_per_ha'] ?? $expectedYieldPerHa);
        $formulaConfig = $model?->formula_config ?? [];
        $copraFactor = (float) ($overrides['copra_conversion_factor'] ?? $baseline['copra_conversion_factor'] ?? $formulaConfig['default_copra_conversion_factor'] ?? 0.235);
        $survivalRatio = (float) ($overrides['survival_ratio'] ?? $this->survivalRatio($planting));

        return [
            'age_years' => $ageYears,
            'variety_code' => $variety?->code,
            'tree_count' => $treeCount,
            'bearing_count' => $bearingCount,
            'bearing_ratio' => round($bearingRatio, 4),
            'survival_ratio' => round($survivalRatio, 4),
            'area_hectares' => $areaHa,
            'plants_per_hectare' => $plantsPerHa,
            'avg_yield_per_plant_kg' => $avgYieldPerPlant,
            'avg_yield_per_tree_kg' => $avgYieldPerPlant,
            'avg_harvest_weight_per_unit_kg' => $avgHarvestWeight,
            'avg_canopy_diameter_m' => $avgCanopy,
            'standard_canopy_diameter_m' => $standardCanopy,
            'base_yield_per_tree_kg' => (float) ($overrides['base_yield_per_tree_kg'] ?? $ageCurveValue),
            'nuts_per_tree' => (float) ($overrides['nuts_per_tree'] ?? $ageCurveValue),
            'copra_conversion_factor' => $copraFactor,
            'standard_yield_kg_per_ha' => $standardYieldPerHa,
            'expected_yield_kg_per_ha' => $expectedYieldPerHa,
            'management_multiplier' => $managementMultiplier,
            'weather_multiplier' => $weatherMultiplier,
            'loss_multiplier' => $lossMultiplier,
            'expected_yield_kg' => $expectedYieldKg,
        ];
    }

    private function ageYears(FarmPlanting $planting, array $overrides): float
    {
        if (isset($overrides['age_years'])) {
            return max(0, (float) $overrides['age_years']);
        }

        $start = $planting->planting_date;
        if (! $start instanceof CarbonInterface) {
            return 0.0;
        }

        $end = isset($overrides['target_harvest_date'])
            ? \Illuminate\Support\Carbon::parse($overrides['target_harvest_date'])
            : now();

        // The specification defines age as the calendar-year difference
        // between the target harvest and the planting date.
        return max(0, (float) ($end->year - $start->year));
    }

    private function survivalRatio(FarmPlanting $planting): float
    {
        $initial = (float) ($planting->initial_planted_count ?? 0);
        $current = $planting->current_alive_count;

        if ($initial <= 0 || $current === null) {
            return 1.0;
        }

        return max(0, (float) $current / $initial);
    }

    /** @return array<string,mixed> */
    private function baselineFor(?YieldCalculationModel $model, ?CropVariety $variety): array
    {
        $formulaConfig = $model?->formula_config ?? [];
        $baselines = $formulaConfig['variety_baselines'] ?? null;
        if (! is_array($baselines) || $variety === null) {
            return [];
        }

        $code = strtoupper(trim((string) $variety->code));
        $name = $this->normalizeName($variety->name);

        foreach ($baselines as $key => $baseline) {
            if (! is_array($baseline)) {
                continue;
            }

            $baselineCode = strtoupper(trim((string) ($baseline['variety_code'] ?? $key)));
            if ($code !== '' && $code === $baselineCode) {
                return $baseline;
            }

            foreach ((array) ($baseline['variety_names'] ?? []) as $alias) {
                $alias = $this->normalizeName($alias);
                if ($alias !== '' && ($name === $alias || str_contains($name, $alias))) {
                    return $baseline;
                }
            }
        }

        return [];
    }

    private function normalizeName(?string $value): string
    {
        return strtolower(trim((string) $value));
    }

    /** @param array<string,float|int> $curve */
    public function lookupAgeCurve(array $curve, float $age): float
    {
        $age = (int) floor($age);

        foreach ($curve as $range => $value) {
            $range = trim((string) $range);

            if (str_ends_with($range, '+')) {
                $min = (int) str_replace('+', '', $range);
                if ($age >= $min) {
                    return (float) $value;
                }
                continue;
            }

            if (str_contains($range, '-')) {
                [$min, $max] = array_map('intval', explode('-', $range, 2));
                if ($age >= $min && $age <= $max) {
                    return (float) $value;
                }
                continue;
            }

            if ((int) $range === $age) {
                return (float) $value;
            }
        }

        return 0.0;
    }

    private function inferModelCode(FarmPlanting $planting): string
    {
        $crop = $planting->crop;
        $type = strtolower((string) $crop?->crop_type);
        $habit = strtolower((string) $crop?->growth_habit);
        $varietyType = strtolower((string) $crop?->variety?->type);
        $scientific = strtolower((string) $crop?->scientific_name);
        $harvest = $crop?->harvest_model;

        return match (true) {
            $habit === 'palm'
                || in_array($varietyType, ['coconut', 'oil palm'], true)
                || str_contains($scientific, 'cocos nucifera')
                || str_contains($scientific, 'elaeis') => 'COCONUT_CROWN_COUNT',
            in_array($varietyType, ['banana', 'pineapple', 'abaca'], true)
                || in_array($habit, ['herb', 'herbaceous'], true)
                || str_contains($scientific, 'ananas')
                || str_contains($scientific, 'musa') => 'MAT_OR_HILL_CYCLE',
            $habit === 'tree'
                || in_array($type, ['tree', 'fruit'], true) => 'TREE_AGE_CANOPY',
            in_array($type, ['grain', 'root', 'vegetable'], true)
                || $harvest === 'one_time' => 'AREA_DENSITY_YIELD',
            default => 'AREA_DENSITY_YIELD',
        };
    }

    /** @param array<string,mixed> $i */
    private function compute(string $code, array $i): float
    {
        $n = fn ($k) => (float) ($i[$k] ?? 0);

        return match ($code) {
            'TREE_AGE_CANOPY' => $n('base_yield_per_tree_kg')
                * $this->canopyFactor($n('avg_canopy_diameter_m'), $n('standard_canopy_diameter_m'))
                * $n('bearing_count')
                * $n('management_multiplier')
                * $n('weather_multiplier'),
            'COCONUT_CROWN_COUNT' => $n('nuts_per_tree')
                * $n('bearing_count')
                * $n('management_multiplier')
                * $n('weather_multiplier')
                * $n('copra_conversion_factor'),
            'MAT_OR_HILL_CYCLE' => $n('avg_harvest_weight_per_unit_kg')
                * $n('bearing_count')
                * $n('management_multiplier')
                * $n('weather_multiplier'),
            'AREA_DENSITY_YIELD' => $n('standard_yield_kg_per_ha')
                * $n('area_hectares')
                * $n('management_multiplier')
                * $n('weather_multiplier')
                * $n('survival_ratio'),
            // Legacy codes remain supported for previously saved crops/logs.
            'TREE_YIELD_V1' => $n('tree_count') * $n('bearing_ratio') * $n('avg_yield_per_tree_kg') * $n('management_multiplier') * $n('weather_multiplier') * $n('loss_multiplier'),
            'ANNUAL_AREA_YIELD_V1' => $n('area_hectares') * $n('expected_yield_kg_per_ha') * $n('weather_multiplier') * $n('loss_multiplier'),
            'CROP_AREA_YIELD_V1' => $n('area_hectares') * $n('plants_per_hectare') * $n('avg_yield_per_plant_kg') * $n('weather_multiplier') * $n('loss_multiplier'),
            default => $n('expected_yield_kg') * $n('weather_multiplier') * $n('loss_multiplier'),
        };
    }

    private function canopyFactor(float $avgCanopy, float $standardCanopy): float
    {
        if ($avgCanopy <= 0 || $standardCanopy <= 0) {
            return 1.0;
        }

        return ($avgCanopy / $standardCanopy) ** 2;
    }
}
