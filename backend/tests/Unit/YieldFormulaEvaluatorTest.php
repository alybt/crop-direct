<?php

namespace Tests\Unit;

use App\Models\Crop;
use App\Models\CropAgronomyProfile;
use App\Models\CropVariety;
use App\Models\FarmPlanting;
use App\Models\YieldCalculationModel;
use App\Services\YieldFormulaEvaluator;
use App\Services\YieldPredictionService;
use InvalidArgumentException;
use Tests\TestCase;

class YieldFormulaEvaluatorTest extends TestCase
{
    public function test_it_evaluates_formulas_with_multiple_variables_and_operator_precedence(): void
    {
        $evaluator = new YieldFormulaEvaluator;

        $result = $evaluator->evaluate(
            '(area_hectares * standard_yield_kg_per_ha + bearing_count) / 2',
            [
                'area_hectares' => 2,
                'standard_yield_kg_per_ha' => 100,
                'bearing_count' => 3,
            ],
        );

        $this->assertSame(101.5, $result);
    }

    public function test_it_evaluates_multiple_assignment_lines_and_reuses_intermediate_values(): void
    {
        $result = (new YieldFormulaEvaluator)->evaluate(
            "n = expected * canopy\nprediction = weather * management + n",
            [
                'expected_yield_kg' => 10,
                'canopy_factor' => 2,
                'weather_multiplier' => 0.9,
                'management_multiplier' => 1.2,
            ],
        );

        $this->assertEqualsWithDelta(21.08, $result, 0.000001);
    }

    public function test_it_rejects_unsupported_variables_and_code_syntax(): void
    {
        $evaluator = new YieldFormulaEvaluator;

        $this->expectException(InvalidArgumentException::class);
        $evaluator->validate('system(1)');
    }

    public function test_it_reports_division_by_zero(): void
    {
        $this->expectException(InvalidArgumentException::class);

        (new YieldFormulaEvaluator)->evaluate('area_hectares / 0', ['area_hectares' => 2]);
    }

    public function test_prediction_uses_the_model_formula(): void
    {
        $model = new YieldCalculationModel([
            'code' => 'CUSTOM_MODEL',
            'formula_config' => [
                'formula' => 'area_hectares * standard_yield_kg_per_ha + bearing_count * canopy_factor',
            ],
        ]);
        $crop = new Crop(['crop_type' => 'grain']);
        $crop->setRelation('calculationModel', $model);
        $crop->setRelation('agronomyProfile', null);
        $crop->setRelation('variety', null);

        $planting = new FarmPlanting([
            'area_hectares' => 2,
            'bearing_count' => 3,
        ]);
        $planting->setRelation('crop', $crop);
        $planting->setRelation('managementLevel', null);

        $result = (new YieldPredictionService(new YieldFormulaEvaluator))->predict($planting, [
            'standard_yield_kg_per_ha' => 100,
        ]);

        $this->assertSame(203.0, $result['predicted_yield_kg']);
    }

    public function test_prediction_exposes_variety_yield_references_from_the_agronomy_profile(): void
    {
        $model = new YieldCalculationModel([
            'code' => 'PROFILE_REFERENCE',
            'formula_config' => ['formula' => 'yield_reference_avg_per_plant_kg'],
        ]);
        $crop = new Crop(['crop_type' => 'tree']);
        $crop->setRelation('calculationModel', $model);
        $crop->setRelation('agronomyProfile', new CropAgronomyProfile([
            'yield_reference_summary' => [
                'per_plant' => [
                    'unit' => 'kg/plant',
                    'min_yield' => 3,
                    'max_yield' => 6,
                    'avg_yield' => 4.5,
                    'reference_count' => 2,
                ],
            ],
        ]));
        $crop->setRelation('variety', null);

        $planting = new FarmPlanting;
        $planting->setRelation('crop', $crop);
        $planting->setRelation('managementLevel', null);

        $result = (new YieldPredictionService(new YieldFormulaEvaluator))->predict($planting);

        $this->assertSame(4.5, $result['predicted_yield_kg']);
        $this->assertSame(4.5, $result['calculation_inputs']['avg_yield_per_plant_kg']);
    }

    public function test_prediction_prefers_the_profile_reference_over_the_age_curve(): void
    {
        $model = new YieldCalculationModel([
            'code' => 'TREE_REFERENCE_BASE',
            'formula_config' => [
                'formula' => 'base_yield_per_tree_kg',
                'variety_baselines' => [
                    'MANGO-CARABAO' => [
                        'variety_code' => 'MANGO-CARABAO',
                        'standard_canopy_m' => 6,
                        'age_yield_curve' => ['4' => 15],
                    ],
                ],
            ],
        ]);
        $crop = new Crop(['crop_type' => 'tree']);
        $crop->setRelation('calculationModel', $model);
        $crop->setRelation('agronomyProfile', new CropAgronomyProfile([
            'min_yield_kg_per_plant_year' => 80,
            'max_yield_kg_per_plant_year' => 120,
        ]));
        $crop->setRelation('variety', new CropVariety([
            'code' => 'MANGO-CARABAO',
            'name' => 'Carabao Mango',
        ]));

        $planting = new FarmPlanting;
        $planting->setRelation('crop', $crop);
        $planting->setRelation('managementLevel', null);

        $result = (new YieldPredictionService(new YieldFormulaEvaluator))->predict($planting, ['age_years' => 4]);

        $this->assertSame(100.0, $result['calculation_inputs']['base_yield_per_tree_kg']);
        $this->assertSame(100.0, $result['predicted_yield_kg']);
    }

    public function test_prediction_falls_back_to_legacy_profile_yield_ranges(): void
    {
        $model = new YieldCalculationModel([
            'code' => 'LEGACY_PROFILE_RANGE',
            'formula_config' => [
                'formula' => 'avg_yield_per_plant_kg + yield_reference_min_per_plant_year_kg + yield_reference_max_per_plant_year_kg',
            ],
        ]);
        $crop = new Crop(['crop_type' => 'tree']);
        $crop->setRelation('calculationModel', $model);
        $crop->setRelation('agronomyProfile', new CropAgronomyProfile([
            'min_yield_kg_per_plant_year' => 2,
            'max_yield_kg_per_plant_year' => 6,
        ]));
        $crop->setRelation('variety', null);

        $planting = new FarmPlanting;
        $planting->setRelation('crop', $crop);
        $planting->setRelation('managementLevel', null);

        $result = (new YieldPredictionService(new YieldFormulaEvaluator))->predict($planting);

        $this->assertSame(12.0, $result['predicted_yield_kg']);
        $this->assertSame(4.0, $result['calculation_inputs']['avg_yield_per_plant_kg']);
        $this->assertSame(2.0, $result['calculation_inputs']['yield_reference_min_per_plant_year_kg']);
        $this->assertSame(6.0, $result['calculation_inputs']['yield_reference_max_per_plant_year_kg']);
    }

    public function test_prediction_converts_per_hectare_references_and_derives_missing_area(): void
    {
        $model = new YieldCalculationModel([
            'code' => 'PER_HECTARE_REFERENCE',
            'formula_config' => [
                'formula' => 'yield_reference_avg_per_hectare_kg * area_hectares + avg_yield_per_plant_kg',
            ],
        ]);
        $crop = new Crop(['crop_type' => 'grain']);
        $crop->setRelation('calculationModel', $model);
        $crop->setRelation('agronomyProfile', new CropAgronomyProfile([
            'plants_per_hectare' => 100,
            'yield_reference_summary' => [
                'per_hectare' => [
                    'unit' => 'kg/ha',
                    'min_yield' => 7000,
                    'max_yield' => 9000,
                    'avg_yield' => 8000,
                    'reference_count' => 1,
                ],
            ],
        ]));
        $crop->setRelation('variety', null);

        $planting = new FarmPlanting(['current_alive_count' => 250]);
        $planting->setRelation('crop', $crop);
        $planting->setRelation('managementLevel', null);

        $result = (new YieldPredictionService(new YieldFormulaEvaluator))->predict($planting);

        $this->assertSame(2.5, $result['calculation_inputs']['area_hectares']);
        $this->assertSame(8000.0, $result['calculation_inputs']['yield_reference_avg_per_hectare_kg']);
        $this->assertSame(80.0, $result['calculation_inputs']['avg_yield_per_plant_kg']);
        $this->assertSame(20080.0, $result['predicted_yield_kg']);
    }
}
