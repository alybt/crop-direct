<?php

namespace App\Services;

use App\Models\CropAgronomyProfile;
use App\Models\CropVariety;
use App\Models\FarmPlanting;
use App\Models\YieldCalculationModel;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

class YieldPredictionService
{
    public function __construct(private readonly YieldFormulaEvaluator $formulaEvaluator) {}

    /**
     * @param  array<string,mixed>  $overrides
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
        $inputs['canopy_factor'] = $this->canopyFactor(
            (float) $inputs['avg_canopy_diameter_m'],
            (float) $inputs['standard_canopy_diameter_m'],
        );
        $predicted = $this->compute($code, $inputs, $formulaModel?->formula_config ?? []);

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
        $plantsPerHa = (float) ($overrides['plants_per_hectare'] ?? $profile?->plants_per_hectare ?? 0);
        $reference = $this->profileYieldReferences($profile);
        $referencePerPlantYield = $reference['per_plant']['avg'] ?? 0.0;
        $referencePerPlantYearYield = $reference['per_plant_year']['avg'] ?? 0.0;
        $referencePerPlantCycleYield = $reference['per_plant_cycle']['avg'] ?? 0.0;
        $referencePerHectareYield = $reference['per_hectare']['avg'] ?? 0.0;

        // A cycle estimate should prefer the per-cycle reference, then a plain
        // per-plant figure, then the annual per-plant range stored on the profile.
        // Per-hectare references are converted to a per-plant rate last, so a
        // model that works per plant still has a usable reference.
        $perPlantFromHectare = $referencePerHectareYield > 0 && $plantsPerHa > 0
            ? $referencePerHectareYield / $plantsPerHa
            : 0.0;
        $defaultPerPlant = (float) ($referencePerPlantCycleYield ?: $referencePerPlantYield ?: $referencePerPlantYearYield ?: $perPlantFromHectare);
        $avgYieldPerPlant = (float) ($overrides['avg_yield_per_plant_kg'] ?? $overrides['avg_yield_per_tree_kg'] ?? $defaultPerPlant);
        $perHectareFromPlants = $defaultPerPlant > 0 && $plantsPerHa > 0
            ? $defaultPerPlant * $plantsPerHa
            : 0.0;
        $expectedYieldPerHa = (float) ($overrides['expected_yield_kg_per_ha'] ?? $referencePerHectareYield ?: $perHectareFromPlants);
        $plantingArea = (float) ($planting->area_hectares ?? 0);
        $areaHa = (float) ($overrides['area_hectares'] ?? ($plantingArea > 0
            ? $plantingArea
            : ($plantsPerHa > 0 ? $treeCount / $plantsPerHa : 0)));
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
        $baselineHarvestWeight = (float) ($baseline['avg_harvest_weight_per_unit_kg'] ?? 0);
        $avgHarvestWeight = (float) ($overrides['avg_harvest_weight_per_unit_kg'] ?? ($avgYieldPerPlant > 0 ? $avgYieldPerPlant : $baselineHarvestWeight));
        $standardYieldPerHa = (float) ($overrides['standard_yield_kg_per_ha'] ?? $expectedYieldPerHa);
        $formulaConfig = $model?->formula_config ?? [];
        $copraFactor = (float) ($overrides['copra_conversion_factor'] ?? $baseline['copra_conversion_factor'] ?? $formulaConfig['default_copra_conversion_factor'] ?? 0.235);
        $survivalRatio = (float) ($overrides['survival_ratio'] ?? $this->survivalRatio($planting));
        // The agronomy-profile reference is the expected yield for this site;
        // the model's age curve is only a fallback when no reference exists.
        $baseYieldPerTree = $avgYieldPerPlant > 0 ? $avgYieldPerPlant : $ageCurveValue;
        $nutsPerTree = (float) ($overrides['nuts_per_tree'] ?? $ageCurveValue);
        if ($nutsPerTree <= 0 && $avgYieldPerPlant > 0 && $copraFactor > 0) {
            $nutsPerTree = $avgYieldPerPlant / $copraFactor;
        }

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
            'yield_reference_avg_per_plant_kg' => $referencePerPlantYield,
            'yield_reference_avg_per_plant_year_kg' => $referencePerPlantYearYield,
            'yield_reference_avg_per_plant_cycle_kg' => $referencePerPlantCycleYield,
            'yield_reference_avg_per_hectare_kg' => $referencePerHectareYield,
            'yield_reference_min_per_plant_kg' => $reference['per_plant']['min'] ?? 0.0,
            'yield_reference_max_per_plant_kg' => $reference['per_plant']['max'] ?? 0.0,
            'yield_reference_min_per_plant_year_kg' => $reference['per_plant_year']['min'] ?? 0.0,
            'yield_reference_max_per_plant_year_kg' => $reference['per_plant_year']['max'] ?? 0.0,
            'yield_reference_min_per_plant_cycle_kg' => $reference['per_plant_cycle']['min'] ?? 0.0,
            'yield_reference_max_per_plant_cycle_kg' => $reference['per_plant_cycle']['max'] ?? 0.0,
            'yield_reference_min_per_hectare_kg' => $reference['per_hectare']['min'] ?? 0.0,
            'yield_reference_max_per_hectare_kg' => $reference['per_hectare']['max'] ?? 0.0,
            'avg_harvest_weight_per_unit_kg' => $avgHarvestWeight,
            'avg_canopy_diameter_m' => $avgCanopy,
            'standard_canopy_diameter_m' => $standardCanopy,
            'base_yield_per_tree_kg' => (float) ($overrides['base_yield_per_tree_kg'] ?? $baseYieldPerTree),
            'nuts_per_tree' => $nutsPerTree,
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
            ? Carbon::parse($overrides['target_harvest_date'])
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

    /**
     * Normalised yield references held on the agronomy profile. Validated
     * references are synced into `yield_reference_summary`; the legacy
     * min/max columns remain the fallback so prediction still works before
     * any admin reference has been validated.
     *
     * @return array<string, array{min:float,max:float,avg:float,count:int,unit:string}|null>
     */
    private function profileYieldReferences(?CropAgronomyProfile $profile): array
    {
        $summary = $profile?->yield_reference_summary;
        $summary = is_array($summary) ? $summary : [];

        $fromSummary = function (string $bucket) use ($summary): ?array {
            $values = $summary[$bucket] ?? null;
            if (! is_array($values)) {
                return null;
            }

            $numbers = array_values(array_filter([
                $this->numericOrNull($values['min_yield'] ?? null),
                $this->numericOrNull($values['max_yield'] ?? null),
                $this->numericOrNull($values['avg_yield'] ?? null),
            ], fn (?float $value) => $value !== null));

            if ($numbers === []) {
                return null;
            }

            $min = min($numbers);
            $max = max($numbers);
            $avg = $this->numericOrNull($values['avg_yield'] ?? null) ?? (($min + $max) / 2);

            return [
                'min' => $min,
                'max' => $max,
                'avg' => min($max, max($min, $avg)),
                'count' => (int) ($values['reference_count'] ?? 0),
                'unit' => (string) ($values['unit'] ?? ''),
            ];
        };

        $fromLegacy = function (?float $min, ?float $max, string $unit): ?array {
            if ($min === null && $max === null) {
                return null;
            }

            $min ??= $max;
            $max ??= $min;
            if ($min === null || $max === null) {
                return null;
            }

            return [
                'min' => min($min, $max),
                'max' => max($min, $max),
                'avg' => (min($min, $max) + max($min, $max)) / 2,
                'count' => 0,
                'unit' => $unit,
            ];
        };

        return [
            'per_plant' => $fromSummary('per_plant'),
            'per_plant_year' => $fromSummary('per_plant_year') ?? $fromLegacy(
                $this->numericOrNull($profile?->min_yield_kg_per_plant_year),
                $this->numericOrNull($profile?->max_yield_kg_per_plant_year),
                'kg/plant/year',
            ),
            'per_plant_cycle' => $fromSummary('per_plant_cycle'),
            'per_hectare' => $fromSummary('per_hectare') ?? $fromLegacy(
                $this->numericOrNull($profile?->min_yield_kg_per_ha),
                $this->numericOrNull($profile?->max_yield_kg_per_ha),
                'kg/ha',
            ),
        ];
    }

    private function numericOrNull(mixed $value): ?float
    {
        return is_numeric($value) ? (float) $value : null;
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
    private function compute(string $code, array $i, array $formulaConfig): float
    {
        $formula = $formulaConfig['formula'] ?? null;
        if ($formula !== null && $formula !== '') {
            if (! is_string($formula)) {
                throw new \InvalidArgumentException('The saved yield formula must be a string.');
            }

            if (trim($formula) !== '') {
                return $this->formulaEvaluator->evaluate($formula, $i);
            }
        }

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
