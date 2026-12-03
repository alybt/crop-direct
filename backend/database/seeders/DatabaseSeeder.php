<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Crop;
use App\Models\CropAgronomyProfile;
use App\Models\CropCategory;
use App\Models\CropMarketPrice;
use App\Models\CropStageTemplate;
use App\Models\CropVariety;
use App\Models\Cycle;
use App\Models\Document;
use App\Models\FarmBusiness;
use App\Models\FarmPlanting;
use App\Models\FarmPlantingYieldLog;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\ManagementLevel;
use App\Models\PestDisease;
use App\Models\PlantingLossLog;
use App\Models\Role;
use App\Models\RoleUser;
use App\Models\User;
use App\Models\YieldCalculationModel;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // ---------- Users ----------
        $admin = User::create([
            'first_name' => 'Juan',
            'middle_name' => 'Mercado',
            'last_name' => 'Admin',
            'email' => 'admin@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'admin',
            'verification' => 'verified',
        ]);

        $owner = User::create([
            'first_name' => 'Rosa',
            'middle_name' => 'Mendoza',
            'last_name' => 'Santos',
            'birthdate' => '1985-04-12',
            'company_name' => 'Santos Mango Farms',
            'business_type' => 'Sole Proprietorship',
            'tin_dti_number' => '123-456-789-000',
            'street' => 'Purok 3, Magsaysay Street',
            'barangay' => 'Barangay Santa Maria',
            'city_municipality' => 'Alicia',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX — Zamboanga Peninsula',
            'postal_code' => '7003',
            'email' => 'owner@cropdirect.ph',
            'phone' => '09171234567',
            'password' => Hash::make('password123'),
            'role' => 'business_owner',
            'verification' => 'verified',
        ]);

        $manager = User::create([
            'first_name' => 'Maria',
            'middle_name' => 'Clara',
            'last_name' => 'Reyes',
            'birthdate' => '1990-08-21',
            'company_name' => 'Santos Mango Farms',
            'business_type' => 'Farm Group / Association',
            'tin_dti_number' => '987-654-321-000',
            'street' => '12 Rizal Avenue',
            'barangay' => 'Barangay Sanito',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX — Zamboanga Peninsula',
            'postal_code' => '7001',
            'email' => 'manager@cropdirect.ph',
            'phone' => '09179876543',
            'password' => Hash::make('password123'),
            'role' => 'manager',
            'verification' => 'verified',
        ]);

        $buyer = User::create([
            'first_name' => 'Carlos',
            'middle_name' => 'Dela',
            'last_name' => 'Cruz',
            'email' => 'buyer@cropdirect.ph',
            'phone' => '09170001111',
            'password' => Hash::make('password123'),
            'role' => 'buyer',
            'verification' => 'verified',
        ]);

        // ---------- Roles ----------
        $adminRole = Role::create(['name' => 'admin']);
        $buyerRole = Role::create(['name' => 'buyer']);
        $businessOwnerRole = Role::create(['name' => 'business_owner']);
        $managerRole = Role::create(['name' => 'manager']);

        RoleUser::create(['user_id' => $admin->id, 'role_id' => $adminRole->id, 'status' => 'approved', 'reviewed_at' => now()]);
        RoleUser::create(['user_id' => $buyer->id, 'role_id' => $buyerRole->id, 'status' => 'approved', 'reviewed_at' => now()]);

        // ---------- Farm Business & Branches ----------
        $business = FarmBusiness::create([
            'owner_user_id' => $owner->id,
            'business_name' => 'Santos Mango Farms',
            'referral_code' => 'SANTOS2026',
            'municipality' => 'Alicia',
            'province' => 'Zamboanga Sibugay',
            'latitude' => 7.5136000,
            'longitude' => 122.9303000,
        ]);

        RoleUser::create([
            'user_id' => $owner->id,
            'role_id' => $businessOwnerRole->id,
            'status' => 'approved',
            'business_id' => $business->id,
            'reviewed_at' => now(),
        ]);

        RoleUser::create([
            'user_id' => $manager->id,
            'role_id' => $managerRole->id,
            'status' => 'approved',
            'business_id' => $business->id,
            'referral_code_used' => 'SANTOS2026',
            'reviewed_at' => now(),
        ]);

        $branchLaPaz = Branch::create([
            'farm_business_id' => $business->id,
            'owner_id' => $owner->id,
            'manager_id' => $manager->id,
            'name' => 'La Paz Mango Branch',
            'address' => 'La Paz, Alicia, Zamboanga Sibugay',
        ]);

        $branchIpil = Branch::create([
            'farm_business_id' => $business->id,
            'owner_id' => $owner->id,
            'manager_id' => $manager->id,
            'name' => 'Ipil Mango Branch',
            'address' => 'Ipil, Zamboanga Sibugay',
        ]);

        // ---------- Documents ----------
        Document::create([
            'user_id' => $owner->id,
            'document_type' => 'Business Permit',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $manager->id,
            'document_type' => 'Government ID',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        // ---------- Crop Library ----------
        $fruit = CropCategory::create(['name' => 'Fruits', 'slug' => 'fruits', 'description' => 'Fruit-bearing crops']);
        $root = CropCategory::create(['name' => 'Root Crops', 'slug' => 'root-crops', 'description' => 'Root and tuber crops']);
        $legume = CropCategory::create(['name' => 'Legumes', 'slug' => 'legumes', 'description' => 'Legume crops']);
        $grain = CropCategory::create(['name' => 'Grains', 'slug' => 'grains', 'description' => 'Cereal and grain crops']);

        $carabaoMango = CropVariety::create([
            'created_by' => $admin->id,
            'name' => 'Carabao Mango',
            'type' => 'Mango',
            'code' => 'MANGO-CARABAO',
            'description' => 'Philippine Carabao mango variety, known for sweetness.',
        ]);
        $picoMango = CropVariety::create([
            'created_by' => $admin->id,
            'name' => 'Pico Mango',
            'type' => 'Mango',
            'code' => 'MANGO-PICO',
            'description' => 'Pico/Piko mango, sweet-tart Philippine mango variety.',
        ]);
        $katchamitaMango = CropVariety::create([
            'created_by' => $admin->id,
            'name' => 'Katchamita Mango',
            'type' => 'Mango',
            'code' => 'MANGO-KATCHAMITA',
            'description' => 'Katchamita/Indian mango, commonly eaten green or ripe.',
        ]);
        $appleMango = CropVariety::create([
            'created_by' => $admin->id,
            'name' => 'Apple Mango',
            'type' => 'Mango',
            'code' => 'MANGO-APPLE',
            'description' => 'Apple mango variety, round fruit with mild sweetness.',
        ]);

        $lakatan = CropVariety::create([
            'created_by' => $admin->id,
            'name' => 'Lakatan Banana',
            'type' => 'Banana',
            'code' => 'BANANA-LAKATAN',
            'description' => 'Popular dessert banana variety in the Philippines.',
        ]);

        $this->call(YieldCalculationModelSeeder::class);

        $treeModel = YieldCalculationModel::where('code', 'TREE_AGE_CANOPY')->firstOrFail();
        $matModel = YieldCalculationModel::where('code', 'MAT_OR_HILL_CYCLE')->firstOrFail();
        $areaModel = YieldCalculationModel::where('code', 'AREA_DENSITY_YIELD')->firstOrFail();

        $mangoBase = [
            'crop_category_id' => $fruit->id,
            'calculation_model_id' => $treeModel->id,
            'scientific_name' => 'Mangifera indica',
            'local_name' => 'Mangga',
            'family' => 'Anacardiaceae',
            'crop_type' => 'fruit',
            'harvest_model' => 'periodic_harvest',
            'growth_habit' => 'tree',
            'life_cycle' => 'perennial',
            'is_active' => true,
        ];
        $mango = Crop::create($mangoBase + ['crop_variety_id' => $carabaoMango->id, 'description' => 'Carabao mango, a major tropical fruit crop in the Philippines.']);
        $picoMangoCrop = Crop::create($mangoBase + ['crop_variety_id' => $picoMango->id, 'description' => 'Pico mango crop record.']);
        $katchamitaMangoCrop = Crop::create($mangoBase + ['crop_variety_id' => $katchamitaMango->id, 'description' => 'Katchamita/Indian mango crop record.']);
        $appleMangoCrop = Crop::create($mangoBase + ['crop_variety_id' => $appleMango->id, 'description' => 'Apple mango crop record.']);

        $banana = Crop::create([
            'crop_category_id' => $fruit->id,
            'crop_variety_id' => $lakatan->id,
            'calculation_model_id' => $matModel->id,
            'scientific_name' => 'Musa acuminata',
            'local_name' => 'Saging',
            'family' => 'Musaceae',
            'crop_type' => 'fruit',
            'harvest_model' => 'continuous',
            'growth_habit' => 'herb',
            'life_cycle' => 'perennial',
            'description' => 'A staple fruit crop with year-round harvest potential.',
            'is_active' => true,
        ]);

        $cassava = Crop::create([
            'crop_category_id' => $root->id,
            'calculation_model_id' => $areaModel->id,
            'scientific_name' => 'Manihot esculenta',
            'local_name' => 'Kamoteng Kahoy',
            'family' => 'Euphorbiaceae',
            'crop_type' => 'root',
            'harvest_model' => 'one_time',
            'growth_habit' => 'shrub',
            'life_cycle' => 'annual',
            'description' => 'A root crop commonly grown for food and processing.',
            'is_active' => true,
        ]);
        $rice = Crop::create([
            'crop_category_id' => $grain->id,
            'calculation_model_id' => $areaModel->id,
            'scientific_name' => 'Oryza sativa',
            'local_name' => 'Palay',
            'family' => 'Poaceae',
            'crop_type' => 'grain',
            'harvest_model' => 'one_time',
            'growth_habit' => 'grass',
            'life_cycle' => 'annual',
            'description' => 'Staple cereal crop grown in Philippine paddies.',
            'is_active' => true,
        ]);
        $corn = Crop::create([
            'crop_category_id' => $grain->id,
            'calculation_model_id' => $areaModel->id,
            'scientific_name' => 'Zea mays',
            'local_name' => 'Mais',
            'family' => 'Poaceae',
            'crop_type' => 'grain',
            'harvest_model' => 'one_time',
            'growth_habit' => 'grass',
            'life_cycle' => 'annual',
            'description' => 'Major grain crop for food and feed.',
            'is_active' => true,
        ]);

        CropAgronomyProfile::create([
            'crop_id' => $mango->id,
            'days_to_maturity' => 120,
            'years_to_first_bearing' => 3.00,
            'productive_lifespan_years' => 40,
            'row_spacing_m' => 10.00,
            'plant_spacing_m' => 10.00,
            'plants_per_hectare' => 100,
            'min_yield_kg_per_plant_year' => 80.000,
            'max_yield_kg_per_plant_year' => 200.000,
            'min_yield_kg_per_ha' => 8000.000,
            'max_yield_kg_per_ha' => 20000.000,
            'min_temp_c' => 24.00,
            'max_temp_c' => 30.00,
            'min_rainfall_mm' => 750,
            'max_rainfall_mm' => 2500,
            'min_altitude_m' => 0,
            'max_altitude_m' => 600,
            'soil_ph_min' => 5.50,
            'soil_ph_max' => 7.50,
            'soil_types' => ['loam', 'sandy loam'],
            'sunlight' => 'full_sun',
            'water_requirement' => 'moderate',
            'planting_months' => [5, 6, 7],
            'harvest_months' => [3, 4, 5],
            'propagation_methods' => ['grafting', 'seed'],
            'notes' => 'Carabao mango performs best in areas with distinct dry season.',
        ]);
        CropAgronomyProfile::create([
            'crop_id' => $banana->id,
            'days_to_maturity' => 300,
            'years_to_first_bearing' => 0.75,
            'productive_lifespan_years' => 5,
            'row_spacing_m' => 3.00,
            'plant_spacing_m' => 2.00,
            'plants_per_hectare' => 1666,
            'min_yield_kg_per_plant_year' => 15.000,
            'max_yield_kg_per_plant_year' => 30.000,
            'min_yield_kg_per_ha' => 25000.000,
            'max_yield_kg_per_ha' => 50000.000,
            'min_temp_c' => 25.00,
            'max_temp_c' => 32.00,
            'min_rainfall_mm' => 1200,
            'max_rainfall_mm' => 2500,
            'min_altitude_m' => 0,
            'max_altitude_m' => 1200,
            'soil_ph_min' => 5.50,
            'soil_ph_max' => 7.00,
            'soil_types' => ['loam', 'clay loam'],
            'sunlight' => 'full_sun',
            'water_requirement' => 'high',
            'planting_months' => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            'harvest_months' => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            'propagation_methods' => ['sucker', 'tissue culture'],
            'notes' => 'Lakatan banana prefers well-drained fertile soil and regular moisture.',
        ]);
        CropAgronomyProfile::create([
            'crop_id' => $cassava->id,
            'days_to_maturity' => 300,
            'years_to_first_bearing' => null,
            'productive_lifespan_years' => 1,
            'row_spacing_m' => 1.00,
            'plant_spacing_m' => 0.75,
            'plants_per_hectare' => 13333,
            'min_yield_kg_per_plant_year' => 1.500,
            'max_yield_kg_per_plant_year' => 4.000,
            'min_yield_kg_per_ha' => 20000.000,
            'max_yield_kg_per_ha' => 40000.000,
            'min_temp_c' => 25.00,
            'max_temp_c' => 29.00,
            'min_rainfall_mm' => 1000,
            'max_rainfall_mm' => 1500,
            'min_altitude_m' => 0,
            'max_altitude_m' => 1000,
            'soil_ph_min' => 5.50,
            'soil_ph_max' => 6.50,
            'soil_types' => ['sandy loam', 'loam'],
            'sunlight' => 'full_sun',
            'water_requirement' => 'moderate',
            'planting_months' => [5, 6, 7, 8],
            'harvest_months' => [2, 3, 4, 5],
            'propagation_methods' => ['stem cutting'],
            'notes' => 'Cassava is drought-tolerant; harvest usually 8-12 months after planting.',
        ]);
        CropAgronomyProfile::create([
            'crop_id' => $rice->id,
            'days_to_maturity' => 120,
            'years_to_first_bearing' => null,
            'productive_lifespan_years' => 1,
            'row_spacing_m' => 0.20,
            'plant_spacing_m' => 0.20,
            'plants_per_hectare' => 250000,
            'min_yield_kg_per_plant_year' => 0.015,
            'max_yield_kg_per_plant_year' => 0.030,
            'min_yield_kg_per_ha' => 3500.000,
            'max_yield_kg_per_ha' => 6000.000,
            'min_temp_c' => 20.00,
            'max_temp_c' => 35.00,
            'min_rainfall_mm' => 1000,
            'max_rainfall_mm' => 2000,
            'min_altitude_m' => 0,
            'max_altitude_m' => 1500,
            'soil_ph_min' => 5.50,
            'soil_ph_max' => 7.00,
            'soil_types' => ['clay', 'clay loam'],
            'sunlight' => 'full_sun',
            'water_requirement' => 'high',
            'planting_months' => [6, 7, 12, 1],
            'harvest_months' => [3, 4, 10, 11],
            'propagation_methods' => ['seed'],
            'notes' => 'Typical irrigated/lowland rice yield range; adjust by season and variety.',
        ]);
        CropAgronomyProfile::create([
            'crop_id' => $corn->id,
            'days_to_maturity' => 100,
            'years_to_first_bearing' => null,
            'productive_lifespan_years' => 1,
            'row_spacing_m' => 0.75,
            'plant_spacing_m' => 0.25,
            'plants_per_hectare' => 53000,
            'min_yield_kg_per_plant_year' => 0.080,
            'max_yield_kg_per_plant_year' => 0.150,
            'min_yield_kg_per_ha' => 4000.000,
            'max_yield_kg_per_ha' => 8000.000,
            'min_temp_c' => 18.00,
            'max_temp_c' => 32.00,
            'min_rainfall_mm' => 500,
            'max_rainfall_mm' => 1200,
            'min_altitude_m' => 0,
            'max_altitude_m' => 1500,
            'soil_ph_min' => 5.50,
            'soil_ph_max' => 7.50,
            'soil_types' => ['loam', 'sandy loam'],
            'sunlight' => 'full_sun',
            'water_requirement' => 'moderate',
            'planting_months' => [4, 5, 10, 11],
            'harvest_months' => [7, 8, 1, 2],
            'propagation_methods' => ['seed'],
            'notes' => 'Corn yield varies by hybrid/OPV and management level.',
        ]);

        foreach ([
            ['stage' => 'Flower Induction', 'sequence' => 1, 'default_duration_days' => 14, 'description' => 'Apply flower inducer and monitor bud break.'],
            ['stage' => 'Flowering', 'sequence' => 2, 'default_duration_days' => 21, 'description' => 'Flower development and pollination.'],
            ['stage' => 'Fruit Set', 'sequence' => 3, 'default_duration_days' => 30, 'description' => 'Small fruit formation and early protection.'],
            ['stage' => 'Fruit Development', 'sequence' => 4, 'default_duration_days' => 45, 'description' => 'Bagging, fertilization, and pest management.'],
            ['stage' => 'Harvest', 'sequence' => 5, 'default_duration_days' => 14, 'description' => 'Harvesting, sorting, and packing.'],
        ] as $stage) {
            CropStageTemplate::create(array_merge($stage, ['crop_id' => $mango->id]));
        }

        // ---------- Pests & Diseases ----------
        $anthracnose = PestDisease::create([
            'name' => 'Anthracnose',
            'scientific_name' => 'Colletotrichum gloeosporioides',
            'category' => 'disease',
            'symptoms' => 'Black spots on leaves, flowers, and fruits.',
            'prevention' => 'Prune for airflow and apply preventive fungicide during wet periods.',
            'treatment' => 'Apply approved fungicide and remove infected plant parts.',
        ]);

        $hopper = PestDisease::create([
            'name' => 'Mango Hopper',
            'scientific_name' => 'Idioscopus clypealis',
            'category' => 'pest',
            'symptoms' => 'Sap-sucking damage causing flower drop and sooty mold.',
            'prevention' => 'Monitor during flowering and maintain orchard sanitation.',
            'treatment' => 'Apply recommended insecticide at flowering stage.',
        ]);

        $mango->pestsDiseases()->attach($anthracnose->id, ['severity' => 'high', 'notes' => 'Common during humid conditions.']);
        $mango->pestsDiseases()->attach($hopper->id, ['severity' => 'medium', 'notes' => 'Monitor closely during flowering.']);

        // ---------- Management Levels ----------
        $lowMgmt = ManagementLevel::create(['code' => 'LOW', 'name' => 'Low Management', 'multiplier' => 0.8000, 'description' => 'Minimal inputs']);
        $stdMgmt = ManagementLevel::create(['code' => 'STANDARD', 'name' => 'Standard Management', 'multiplier' => 1.0000, 'description' => 'Recommended practice']);
        $highMgmt = ManagementLevel::create(['code' => 'HIGH', 'name' => 'High Management', 'multiplier' => 1.2000, 'description' => 'Intensive management']);

        // ---------- Farm Plantings ----------
        $planting1 = FarmPlanting::create([
            'branch_id' => $branchLaPaz->id,
            'business_id' => $business->id,
            'crop_id' => $mango->id,
            'management_level_id' => $stdMgmt->id,
            'batch_label' => 'LP-MANGO-2026-A',
            'planting_date' => '2022-06-15',
            'initial_planted_count' => 120,
            'current_alive_count' => 115,
            'bearing_count' => 100,
            'area_hectares' => 1.2000,
            'avg_canopy_diameter_m' => 6.50,
            'management_level' => 'Standard Management',
            'management_multiplier' => 1.0000,
            'status' => 'active',
        ]);

        $planting2 = FarmPlanting::create([
            'branch_id' => $branchIpil->id,
            'business_id' => $business->id,
            'crop_id' => $banana->id,
            'management_level_id' => $highMgmt->id,
            'batch_label' => 'IP-BANANA-2026-A',
            'planting_date' => '2025-01-10',
            'initial_planted_count' => 300,
            'current_alive_count' => 290,
            'bearing_count' => 220,
            'area_hectares' => 0.8000,
            'management_level' => 'High Management',
            'management_multiplier' => 1.2000,
            'status' => 'active',
        ]);

        // ---------- Cycles ----------
        $cycle1 = Cycle::create([
            'farm_planting_id' => $planting1->id,
            'crop_id' => $mango->id,
            'farmer_id' => $manager->id,
            'tree_count' => 100,
            'total_puhunan' => 85000.00,
            'status' => 'harvested',
            'target_profit' => 60000.00,
            'length_days' => 120,
            'starting_date' => '2026-01-10',
            'end_date' => '2026-05-10',
            'stage' => 'harvest',
            'date_from' => '2026-01-10',
            'date_to' => '2026-05-10',
        ]);

        $planting1->update(['cycle_id' => $cycle1->id]);

        // ---------- Loss Logs ----------
        PlantingLossLog::create([
            'planting_id' => $planting1->id,
            'recorded_by' => $manager->id,
            'pest_disease_id' => $anthracnose->id,
            'loss_category' => 'disease',
            'loss_date' => '2026-03-15',
            'lost_count' => 3,
            'loss_reason' => 'Anthracnose infection',
            'specific_issue' => 'Fruit drop on affected trees',
            'action_taken' => 'Applied fungicide and removed infected fruits.',
            'created_at' => now(),
        ]);

        PlantingLossLog::create([
            'planting_id' => $planting1->id,
            'recorded_by' => $manager->id,
            'pest_disease_id' => $hopper->id,
            'loss_category' => 'pest',
            'loss_date' => '2026-02-20',
            'lost_count' => 2,
            'loss_reason' => 'Mango hopper infestation',
            'specific_issue' => 'Flower damage',
            'action_taken' => 'Applied recommended insecticide.',
            'created_at' => now(),
        ]);

        // ---------- Yield Logs ----------
        $yieldLog1 = FarmPlantingYieldLog::create([
            'planting_id' => $planting1->id,
            'cycle_id' => $cycle1->id,
            'calculation_model_id' => $treeModel->id,
            'target_harvest_date' => '2026-05-10',
            'weather_multiplier' => 0.9500,
            'calculation_inputs' => [
                'age_years' => 4,
                'variety_code' => 'MANGO-CARABAO',
                'base_yield_per_tree_kg' => 15,
                'avg_canopy_diameter_m' => 6.5,
                'standard_canopy_diameter_m' => 6.0,
                'bearing_count' => 100,
                'management_multiplier' => 1.0,
                'weather_multiplier' => 0.95,
            ],
            'predicted_yield_kg' => 1672.396,
            'actual_yield_kg' => 9500.000,
            'quantity_harvested_kg' => 9500.000,
            'quantity_remaining_kg' => 4200.000,
            'quality_grade' => 'Class A',
            'harvested_at' => '2026-05-08',
            'created_at' => now(),
        ]);

        $yieldLog2 = FarmPlantingYieldLog::create([
            'planting_id' => $planting1->id,
            'cycle_id' => $cycle1->id,
            'calculation_model_id' => $treeModel->id,
            'target_harvest_date' => '2026-05-10',
            'weather_multiplier' => 0.9500,
            'calculation_inputs' => [
                'age_years' => 4,
                'variety_code' => 'MANGO-CARABAO',
                'base_yield_per_tree_kg' => 15,
                'avg_canopy_diameter_m' => 6.5,
                'standard_canopy_diameter_m' => 6.0,
                'bearing_count' => 100,
                'management_multiplier' => 1.0,
                'weather_multiplier' => 0.95,
            ],
            'predicted_yield_kg' => 1672.396,
            'actual_yield_kg' => 9500.000,
            'quantity_harvested_kg' => 2500.000,
            'quantity_remaining_kg' => 2500.000,
            'quality_grade' => 'Class B',
            'harvested_at' => '2026-05-08',
            'created_at' => now(),
        ]);

        // ---------- Marketplace ----------
        Listing::create([
            'yield_log_id' => $yieldLog1->id,
            'quantity_kg' => 1000.000,
            'asking_price_per_kg' => 58.00,
            'is_transportation_avail' => true,
            'status' => 'available',
        ]);

        // ---------- Crop Market Prices (sample Philippine reference) ----------
        $marketPrices = [
            ['crop_id'=>$mango->id,'crop_variety_id'=>$carabaoMango->id,'crop_name'=>'Mango','variety_name'=>'Carabao Mango','region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>80,'max_price'=>120,'avg_price'=>100,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$picoMangoCrop->id ?? null,'crop_variety_id'=>$picoMango->id,'crop_name'=>'Mango','variety_name'=>'Pico Mango','region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>60,'max_price'=>90,'avg_price'=>75,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$katchamitaMangoCrop->id ?? null,'crop_variety_id'=>$katchamitaMango->id,'crop_name'=>'Mango','variety_name'=>'Katchamita Mango','region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>50,'max_price'=>80,'avg_price'=>65,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$appleMangoCrop->id ?? null,'crop_variety_id'=>$appleMango->id,'crop_name'=>'Mango','variety_name'=>'Apple Mango','region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>70,'max_price'=>110,'avg_price'=>90,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$banana->id,'crop_variety_id'=>$lakatan->id,'crop_name'=>'Banana','variety_name'=>'Lakatan','region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>60,'max_price'=>90,'avg_price'=>75,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$cassava->id,'crop_variety_id'=>null,'crop_name'=>'Cassava','variety_name'=>null,'region'=>'Zamboanga Peninsula','market'=>'Zamboanga City','unit'=>'kg','min_price'=>20,'max_price'=>35,'avg_price'=>28,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$rice->id,'crop_variety_id'=>null,'crop_name'=>'Rice','variety_name'=>'Well-milled','region'=>'National Capital Region','market'=>'Metro Manila','unit'=>'kg','min_price'=>45,'max_price'=>55,'avg_price'=>50,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
            ['crop_id'=>$corn->id,'crop_variety_id'=>null,'crop_name'=>'Corn','variety_name'=>'White corn','region'=>'Northern Mindanao','market'=>'Cagayan de Oro','unit'=>'kg','min_price'=>25,'max_price'=>35,'avg_price'=>30,'source'=>'DA Bantay Presyo (sample)','price_date'=>'2026-05-01'],
        ];
        foreach ($marketPrices as $mp) { CropMarketPrice::create($mp + ['currency' => 'PHP']); }

        LocalBuy::create([
            'yield_log_id' => $yieldLog1->id,
            'quantity' => 300.000,
            'price_per_kg' => 56.00,
        ]);
    }
}
