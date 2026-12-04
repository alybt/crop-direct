<?php

namespace Database\Seeders;

use App\Models\Crop;
use App\Models\YieldCalculationModel;
use Illuminate\Database\Seeder;

/**
 * Loads the four standardized yield models defined in
 * documents/Philippine_Crop_Yield_Calculation_Spec.pdf.
 */
class YieldCalculationModelSeeder extends Seeder
{
    public function run(): void
    {
        $managementMultipliers = [
            'low_maintenance' => 0.65,
            'standard_care' => 1.00,
            'intensive_care' => 1.30,
        ];

        $weatherMultipliers = [
            'pre_season_planning' => 1.00,
            'flowering_excess_rain' => 0.70,
            'flowering_favorable' => 1.10,
            'fruit_development_drought' => 0.75,
            'pre_harvest_typhoon_min' => 0.60,
            'pre_harvest_typhoon_max' => 0.80,
        ];

        $common = [
            'specification' => 'Philippine Crop Yield Calculation Specification',
            'model_version' => '1.0',
            'management_multipliers' => $managementMultipliers,
            'weather_multipliers' => $weatherMultipliers,
            'default_management_multiplier' => 1.00,
            'default_weather_multiplier' => 1.00,
        ];

        $tree = YieldCalculationModel::updateOrCreate(
            ['code' => 'TREE_AGE_CANOPY'],
            [
                'name' => 'Fruit & Cash Trees (Age + Canopy)',
                'description' => 'Predicted yield (kg) = BaseYield(Age) × CanopyFactor × BearingCount × ManagementMultiplier × WeatherMultiplier. Applicable to mango, durian, cacao, coffee, calamansi, lanzones, rambutan, jackfruit, and avocado.',
                'required_inputs' => [
                    'age_years',
                    'variety_code',
                    'bearing_count',
                    'avg_canopy_diameter_m',
                    'standard_canopy_diameter_m',
                    'management_multiplier',
                    'weather_multiplier',
                ],
                'formula_config' => $common + [
                    'formula' => 'base_yield_per_tree_kg * canopy_factor * bearing_count * management_multiplier * weather_multiplier',
                    'canopy_factor_formula' => '(avg_canopy_diameter_m / standard_canopy_diameter_m)^2',
                    'age_lookup' => 'age_yield_curve',
                    'output_unit' => 'kg',
                    'applicable_crops' => [
                        'Mango (Carabao, Pico)', 'Durian (Puyat, Arancillo)', 'Cacao (UF18, BR25)',
                        'Coffee (Robusta, Arabica)', 'Calamansi', 'Lanzones', 'Rambutan', 'Jackfruit', 'Avocado',
                    ],
                    'variety_baselines' => [
                        'MANGO-CARABAO' => [
                            'variety_code' => 'MANGO-CARABAO',
                            'variety_names' => ['Carabao Mango', 'Carabao'],
                            'standard_canopy_m' => 6.00,
                            'unit' => 'kg/tree/year',
                            'age_yield_curve' => [
                                '0-3' => 0, '4' => 15, '5' => 30, '6-9' => 85, '10-14' => 160, '15+' => 250,
                            ],
                        ],
                        'DURIAN-PUYAT' => [
                            'variety_code' => 'DURIAN-PUYAT',
                            'variety_names' => ['Puyat Durian', 'Puyat'],
                            'standard_canopy_m' => 4.50,
                            'unit' => 'kg/tree/year',
                            'age_yield_curve' => [
                                '0-3' => 0, '4' => 20, '5' => 45, '6-10' => 95, '11+' => 140,
                            ],
                        ],
                        'CACAO-UF18' => [
                            'variety_code' => 'CACAO-UF18',
                            'variety_names' => ['UF18 Cacao', 'UF18'],
                            'standard_canopy_m' => 3.50,
                            'unit' => 'kg dry beans/tree/year',
                            'age_yield_curve' => [
                                '0-1' => 0, '2' => 0.4, '3' => 1.1, '4' => 1.8, '5-15' => 2.5, '16+' => 1.5,
                            ],
                        ],
                        'COFFEE-ROBUSTA' => [
                            'variety_code' => 'COFFEE-ROBUSTA',
                            'variety_names' => ['Robusta Coffee', 'Robusta'],
                            'standard_canopy_m' => 2.50,
                            'unit' => 'kg green beans/tree/year',
                            'age_yield_curve' => [
                                '0-2' => 0, '3' => 0.5, '4' => 1.2, '5-15' => 2.0, '16+' => 1.2,
                            ],
                        ],
                    ],
                ],
            ],
        );

        $coconut = YieldCalculationModel::updateOrCreate(
            ['code' => 'COCONUT_CROWN_COUNT'],
            [
                'name' => 'Palms & Crown-Bearing Trees',
                'description' => 'Predicted nuts = NutsPerTree(Age) × BearingCount × ManagementMultiplier × WeatherMultiplier. Predicted copra (kg) = Predicted nuts × CopraConversionFactor. Applicable to coconut and oil palm.',
                'required_inputs' => [
                    'age_years',
                    'variety_code',
                    'bearing_count',
                    'management_multiplier',
                    'weather_multiplier',
                    'copra_conversion_factor',
                ],
                'formula_config' => $common + [
                    'formula' => 'nuts_per_tree * bearing_count * management_multiplier * weather_multiplier * copra_conversion_factor',
                    'copra_formula' => 'predicted_nuts * copra_conversion_factor',
                    'age_lookup' => 'age_yield_curve',
                    'output_unit' => 'kg copra',
                    'applicable_crops' => [
                        'Coconut (Tacunan Dwarf, Laguna Tall, PCA Hybrids)', 'Oil Palm',
                    ],
                    'default_copra_conversion_factor' => 0.235,
                    'copra_conversion_note' => 'Standard Philippine average: ~0.22-0.25 kg dry copra per nut, or ~4.0-4.5 nuts per kg copra.',
                    'variety_baselines' => [
                        'COCONUT-TACUNAN' => [
                            'variety_code' => 'COCONUT-TACUNAN',
                            'variety_names' => ['Tacunan Dwarf Coconut', 'Tacunan Dwarf', 'Tacunan'],
                            'standard_canopy_m' => 4.00,
                            'unit' => 'nuts/tree/year',
                            'copra_conversion_factor' => 0.235,
                            'age_yield_curve' => [
                                '0-2' => 0, '3' => 25, '4' => 55, '5' => 80, '6-35' => 100, '36+' => 65,
                            ],
                        ],
                    ],
                ],
            ],
        );

        $mat = YieldCalculationModel::updateOrCreate(
            ['code' => 'MAT_OR_HILL_CYCLE'],
            [
                'name' => 'Clumping / Hill & Mat Crops',
                'description' => 'Predicted yield (kg) = AvgHarvestWeightPerUnit (kg) × BearingCount × ManagementMultiplier × WeatherMultiplier. Applicable to banana, pineapple, and abaca.',
                'required_inputs' => [
                    'variety_code',
                    'bearing_count',
                    'avg_harvest_weight_per_unit_kg',
                    'management_multiplier',
                    'weather_multiplier',
                ],
                'formula_config' => $common + [
                    'formula' => 'avg_harvest_weight_per_unit_kg * bearing_count * management_multiplier * weather_multiplier',
                    'output_unit' => 'kg',
                    'applicable_crops' => [
                        'Banana (Lakatan, Latundan, Cardaba/Saba)', 'Pineapple (MD2, Smooth Cayenne, Queen)', 'Abaca',
                    ],
                    'variety_baselines' => [
                        'BANANA-LAKATAN' => [
                            'variety_code' => 'BANANA-LAKATAN',
                            'variety_names' => ['Lakatan Banana', 'Lakatan'],
                            'avg_harvest_weight_per_unit_kg' => 18.0,
                            'unit' => 'kg/mat',
                        ],
                        'PINEAPPLE-MD2' => [
                            'variety_code' => 'PINEAPPLE-MD2',
                            'variety_names' => ['MD2 Pineapple', 'MD2'],
                            'avg_harvest_weight_per_unit_kg' => 1.75,
                            'unit' => 'kg/fruit',
                            'avg_harvest_weight_range_kg' => [1.5, 2.0],
                        ],
                    ],
                ],
            ],
        );

        $area = YieldCalculationModel::updateOrCreate(
            ['code' => 'AREA_DENSITY_YIELD'],
            [
                'name' => 'Area-Based Row & Field Crops',
                'description' => 'Predicted yield (kg) = StandardYieldPerHectare (kg/ha) × AreaHectares × ManagementMultiplier × WeatherMultiplier. When plant counts are tracked, multiply by (current_alive_count / initial_planted_count). Applicable to rice, corn, cassava, sweet potato, eggplant, bitter gourd, tomato, and squash.',
                'required_inputs' => [
                    'standard_yield_kg_per_ha',
                    'area_hectares',
                    'management_multiplier',
                    'weather_multiplier',
                    'survival_ratio',
                ],
                'formula_config' => $common + [
                    'formula' => 'standard_yield_kg_per_ha * area_hectares * management_multiplier * weather_multiplier * survival_ratio',
                    'survival_ratio_formula' => 'current_alive_count / initial_planted_count',
                    'output_unit' => 'kg',
                    'applicable_crops' => [
                        'Rice (Palay)', 'Corn (Yellow/White)', 'Cassava', 'Sweet Potato (Kamote)',
                        'Eggplant (Talong)', 'Bitter Gourd (Ampalaya)', 'Tomato', 'Squash',
                    ],
                ],
            ],
        );

        // Move crops that still point at the old generic models onto the
        // specification models, then remove the obsolete model rows.
        $legacyMap = [
            'TREE_YIELD_V1' => $tree->id,
            'ANNUAL_AREA_YIELD_V1' => $area->id,
            'CROP_AREA_YIELD_V1' => $area->id,
        ];

        foreach ($legacyMap as $legacyCode => $modelId) {
            $legacy = YieldCalculationModel::where('code', $legacyCode)->first();
            if ($legacy === null) {
                continue;
            }

            Crop::where('calculation_model_id', $legacy->id)->update(['calculation_model_id' => $modelId]);
            $legacy->yieldLogs()->update(['calculation_model_id' => $modelId]);
            $legacy->delete();
        }

        // Keep growth-habit based assignments aligned with the spec even if
        // the legacy rows were already gone.
        Crop::whereHas('variety', function ($query) {
            $query->where('type', 'Banana');
        })->update(['calculation_model_id' => $mat->id]);

        Crop::where(function ($query) use ($coconut) {
            $query->where('growth_habit', 'palm')
                ->orWhereHas('variety', function ($query) {
                    $query->where('type', 'Coconut');
                });
        })->update(['calculation_model_id' => $coconut->id]);

        Crop::whereIn('crop_type', ['grain', 'root', 'vegetable'])
            ->where(function ($query) {
                $query->where('growth_habit', '!=', 'tree')->orWhereNull('growth_habit');
            })
            ->update(['calculation_model_id' => $area->id]);
    }
}
