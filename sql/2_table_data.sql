-- ============================================================
-- CropDirect Seed Data for 2_table.sql (MySQL / MariaDB)
-- ============================================================

-- ---------- Users ----------
INSERT INTO users (id, first_name, middle_name, last_name, birthdate, company_name, business_type, tin_dti_number, street, barangay, city_municipality, province, region, postal_code, email, phone, email_verified_at, phone_verified_at, password, role, verification, deleted_at) VALUES
(1, 'Juan', 'Mercado', 'Admin', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'admin@cropdirect.ph', NULL, NOW(), NULL, '$2y$12$examplehashedpasswordadmin', 'admin', 'verified', NULL),
(2, 'Rosa', 'Mendoza', 'Santos', '1985-04-12', 'Santos Mango Farms', 'Sole Proprietorship', '123-456-789-000', 'Purok 3, Magsaysay Street', 'Barangay Santa Maria', 'Alicia', 'Zamboanga Sibugay', 'Region IX — Zamboanga Peninsula', '7003', 'owner@cropdirect.ph', '09171234567', NOW(), NOW(), '$2y$12$examplehashedpasswordowner', 'business_owner', 'verified', NULL),
(3, 'Maria', 'Clara', 'Reyes', '1990-08-21', 'Santos Mango Farms', 'Farm Group / Association', '987-654-321-000', '12 Rizal Avenue', 'Barangay Sanito', 'Ipil', 'Zamboanga Sibugay', 'Region IX — Zamboanga Peninsula', '7001', 'manager@cropdirect.ph', '09179876543', NOW(), NOW(), '$2y$12$examplehashedpasswordmanager', 'manager', 'verified', NULL),
(4, 'Carlos', 'Dela', 'Cruz', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'buyer@cropdirect.ph', '09170001111', NOW(), NULL, '$2y$12$examplehashedpasswordbuyer', 'buyer', 'verified', NULL);

-- ---------- Roles ----------
INSERT INTO roles (id, name, created_at, updated_at) VALUES
(1, 'admin', NOW(), NOW()),
(2, 'buyer', NOW(), NOW()),
(3, 'business_owner', NOW(), NOW()),
(4, 'manager', NOW(), NOW());

-- ---------- Farm Businesses ----------
INSERT INTO farm_businesses (id, owner_user_id, business_name, referral_code, municipality, province, latitude, longitude, created_at, updated_at) VALUES
(1, 2, 'Santos Mango Farms', 'SANTOS2026', 'Alicia', 'Zamboanga Sibugay', 7.5136000, 122.9303000, NOW(), NOW());

-- ---------- Role Assignments ----------
INSERT INTO role_user (id, user_id, role_id, status, business_id, referral_code_used, rejection_reason, reviewed_at, reviewed_by, created_at, updated_at) VALUES
(1, 1, 1, 'approved', NULL, NULL, NULL, NOW(), NULL, NOW(), NOW()),
(2, 4, 2, 'approved', NULL, NULL, NULL, NOW(), NULL, NOW(), NOW()),
(3, 2, 3, 'approved', 1, NULL, NULL, NOW(), 1, NOW(), NOW()),
(4, 3, 4, 'approved', 1, 'SANTOS2026', NULL, NOW(), 1, NOW(), NOW());

-- ---------- Branches ----------
INSERT INTO branches (id, farm_business_id, owner_id, manager_id, name, address, created_at, updated_at) VALUES
(1, 1, 2, 3, 'La Paz Mango Branch', 'La Paz, Alicia, Zamboanga Sibugay', NOW(), NOW()),
(2, 1, 2, 3, 'Ipil Mango Branch', 'Ipil, Zamboanga Sibugay', NOW(), NOW());

-- ---------- Documents ----------
INSERT INTO documents (id, user_id, document_type, status, verified_at) VALUES
(1, 2, 'Business Permit', 'approved', NOW()),
(2, 3, 'Government ID', 'approved', NOW());

-- ---------- Crop Categories ----------
INSERT INTO crop_categories (id, name, slug, description, created_at, updated_at) VALUES
(1, 'Fruits', 'fruits', 'Fruit-bearing crops', NOW(), NOW()),
(2, 'Root Crops', 'root-crops', 'Root and tuber crops', NOW(), NOW()),
(3, 'Legumes', 'legumes', 'Legume crops', NOW(), NOW()),
(4, 'Grains', 'grains', 'Cereal and grain crops', NOW(), NOW());

-- ---------- Crop Varieties ----------
INSERT INTO crop_varieties (id, created_by, name, type, code, description, created_at, updated_at) VALUES
(1, 1, 'Carabao Mango', 'Mango', 'MANGO-CARABAO', 'Philippine Carabao mango variety, known for sweetness.', NOW(), NOW()),
(2, 1, 'Lakatan Banana', 'Banana', 'BANANA-LAKATAN', 'Popular dessert banana variety in the Philippines.', NOW(), NOW()),
(3, 1, 'Pico Mango', 'Mango', 'MANGO-PICO', 'Pico/Piko mango, sweet-tart Philippine mango variety.', NOW(), NOW()),
(4, 1, 'Katchamita Mango', 'Mango', 'MANGO-KATCHAMITA', 'Katchamita/Indian mango, commonly eaten green or ripe.', NOW(), NOW()),
(5, 1, 'Apple Mango', 'Mango', 'MANGO-APPLE', 'Apple mango variety, round fruit with mild sweetness.', NOW(), NOW());

-- ---------- Yield Calculation Models ----------
-- Source: documents/Philippine_Crop_Yield_Calculation_Spec.pdf
INSERT INTO yield_calculation_models (id, code, name, description, required_inputs, formula_config, created_at, updated_at) VALUES
(1, 'TREE_AGE_CANOPY', 'Fruit & Cash Trees (Age + Canopy)',
 'Predicted yield (kg) = BaseYield(Age) x CanopyFactor x BearingCount x ManagementMultiplier x WeatherMultiplier. Applicable to mango, durian, cacao, coffee, calamansi, lanzones, rambutan, jackfruit, and avocado.',
 JSON_ARRAY('age_years', 'variety_code', 'bearing_count', 'avg_canopy_diameter_m', 'standard_canopy_diameter_m', 'management_multiplier', 'weather_multiplier'),
 JSON_OBJECT(
  'specification', 'Philippine Crop Yield Calculation Specification',
  'model_version', '1.0',
  'default_management_multiplier', 1.00,
  'default_weather_multiplier', 1.00,
  'formula', 'base_yield_per_tree_kg * canopy_factor * bearing_count * management_multiplier * weather_multiplier',
  'canopy_factor_formula', '(avg_canopy_diameter_m / standard_canopy_diameter_m)^2',
  'age_lookup', 'age_yield_curve',
  'output_unit', 'kg',
  'management_multipliers', JSON_OBJECT('low_maintenance', 0.65, 'standard_care', 1.00, 'intensive_care', 1.30),
  'weather_multipliers', JSON_OBJECT('pre_season_planning', 1.00, 'flowering_excess_rain', 0.70, 'flowering_favorable', 1.10, 'fruit_development_drought', 0.75, 'pre_harvest_typhoon_min', 0.60, 'pre_harvest_typhoon_max', 0.80),
  'variety_baselines', JSON_OBJECT(
   'MANGO-CARABAO', JSON_OBJECT('variety_code', 'MANGO-CARABAO', 'variety_names', JSON_ARRAY('Carabao Mango', 'Carabao'), 'standard_canopy_m', 6.00, 'unit', 'kg/tree/year', 'age_yield_curve', JSON_OBJECT('0-3', 0, '4', 15, '5', 30, '6-9', 85, '10-14', 160, '15+', 250)),
   'DURIAN-PUYAT', JSON_OBJECT('variety_code', 'DURIAN-PUYAT', 'variety_names', JSON_ARRAY('Puyat Durian', 'Puyat'), 'standard_canopy_m', 4.50, 'unit', 'kg/tree/year', 'age_yield_curve', JSON_OBJECT('0-3', 0, '4', 20, '5', 45, '6-10', 95, '11+', 140)),
   'CACAO-UF18', JSON_OBJECT('variety_code', 'CACAO-UF18', 'variety_names', JSON_ARRAY('UF18 Cacao', 'UF18'), 'standard_canopy_m', 3.50, 'unit', 'kg dry beans/tree/year', 'age_yield_curve', JSON_OBJECT('0-1', 0, '2', 0.4, '3', 1.1, '4', 1.8, '5-15', 2.5, '16+', 1.5)),
   'COFFEE-ROBUSTA', JSON_OBJECT('variety_code', 'COFFEE-ROBUSTA', 'variety_names', JSON_ARRAY('Robusta Coffee', 'Robusta'), 'standard_canopy_m', 2.50, 'unit', 'kg green beans/tree/year', 'age_yield_curve', JSON_OBJECT('0-2', 0, '3', 0.5, '4', 1.2, '5-15', 2.0, '16+', 1.2))
  )
 ),
 NOW(), NOW()),
(2, 'COCONUT_CROWN_COUNT', 'Palms & Crown-Bearing Trees',
 'Predicted nuts = NutsPerTree(Age) x BearingCount x ManagementMultiplier x WeatherMultiplier. Predicted copra (kg) = Predicted nuts x CopraConversionFactor. Applicable to coconut and oil palm.',
 JSON_ARRAY('age_years', 'variety_code', 'bearing_count', 'management_multiplier', 'weather_multiplier', 'copra_conversion_factor'),
 JSON_OBJECT(
  'specification', 'Philippine Crop Yield Calculation Specification',
  'model_version', '1.0',
  'default_management_multiplier', 1.00,
  'default_weather_multiplier', 1.00,
  'formula', 'nuts_per_tree * bearing_count * management_multiplier * weather_multiplier',
  'copra_formula', 'predicted_nuts * copra_conversion_factor',
  'age_lookup', 'age_yield_curve',
  'output_unit', 'kg copra',
  'default_copra_conversion_factor', 0.235,
  'copra_conversion_note', 'Standard Philippine average: ~0.22-0.25 kg dry copra per nut, or ~4.0-4.5 nuts per kg copra.',
  'management_multipliers', JSON_OBJECT('low_maintenance', 0.65, 'standard_care', 1.00, 'intensive_care', 1.30),
  'weather_multipliers', JSON_OBJECT('pre_season_planning', 1.00, 'flowering_excess_rain', 0.70, 'flowering_favorable', 1.10, 'fruit_development_drought', 0.75, 'pre_harvest_typhoon_min', 0.60, 'pre_harvest_typhoon_max', 0.80),
  'variety_baselines', JSON_OBJECT(
   'COCONUT-TACUNAN', JSON_OBJECT('variety_code', 'COCONUT-TACUNAN', 'variety_names', JSON_ARRAY('Tacunan Dwarf Coconut', 'Tacunan Dwarf', 'Tacunan'), 'standard_canopy_m', 4.00, 'unit', 'nuts/tree/year', 'copra_conversion_factor', 0.235, 'age_yield_curve', JSON_OBJECT('0-2', 0, '3', 25, '4', 55, '5', 80, '6-35', 100, '36+', 65))
  )
 ),
 NOW(), NOW()),
(3, 'MAT_OR_HILL_CYCLE', 'Clumping / Hill & Mat Crops',
 'Predicted yield (kg) = AvgHarvestWeightPerUnit (kg) x BearingCount x ManagementMultiplier x WeatherMultiplier. Applicable to banana, pineapple, and abaca.',
 JSON_ARRAY('variety_code', 'bearing_count', 'avg_harvest_weight_per_unit_kg', 'management_multiplier', 'weather_multiplier'),
 JSON_OBJECT(
  'specification', 'Philippine Crop Yield Calculation Specification',
  'model_version', '1.0',
  'default_management_multiplier', 1.00,
  'default_weather_multiplier', 1.00,
  'formula', 'avg_harvest_weight_per_unit_kg * bearing_count * management_multiplier * weather_multiplier',
  'output_unit', 'kg',
  'management_multipliers', JSON_OBJECT('low_maintenance', 0.65, 'standard_care', 1.00, 'intensive_care', 1.30),
  'weather_multipliers', JSON_OBJECT('pre_season_planning', 1.00, 'flowering_excess_rain', 0.70, 'flowering_favorable', 1.10, 'fruit_development_drought', 0.75, 'pre_harvest_typhoon_min', 0.60, 'pre_harvest_typhoon_max', 0.80),
  'variety_baselines', JSON_OBJECT(
   'BANANA-LAKATAN', JSON_OBJECT('variety_code', 'BANANA-LAKATAN', 'variety_names', JSON_ARRAY('Lakatan Banana', 'Lakatan'), 'avg_harvest_weight_per_unit_kg', 18.0, 'unit', 'kg/mat'),
   'PINEAPPLE-MD2', JSON_OBJECT('variety_code', 'PINEAPPLE-MD2', 'variety_names', JSON_ARRAY('MD2 Pineapple', 'MD2'), 'avg_harvest_weight_per_unit_kg', 1.75, 'unit', 'kg/fruit', 'avg_harvest_weight_range_kg', JSON_ARRAY(1.5, 2.0))
  )
 ),
 NOW(), NOW()),
(4, 'AREA_DENSITY_YIELD', 'Area-Based Row & Field Crops',
 'Predicted yield (kg) = StandardYieldPerHectare (kg/ha) x AreaHectares x ManagementMultiplier x WeatherMultiplier. When plant counts are tracked, multiply by (current_alive_count / initial_planted_count). Applicable to rice, corn, cassava, sweet potato, eggplant, bitter gourd, tomato, and squash.',
 JSON_ARRAY('standard_yield_kg_per_ha', 'area_hectares', 'management_multiplier', 'weather_multiplier', 'survival_ratio'),
 JSON_OBJECT(
  'specification', 'Philippine Crop Yield Calculation Specification',
  'model_version', '1.0',
  'default_management_multiplier', 1.00,
  'default_weather_multiplier', 1.00,
  'formula', 'standard_yield_kg_per_ha * area_hectares * management_multiplier * weather_multiplier * survival_ratio',
  'survival_ratio_formula', 'current_alive_count / initial_planted_count',
  'output_unit', 'kg',
  'management_multipliers', JSON_OBJECT('low_maintenance', 0.65, 'standard_care', 1.00, 'intensive_care', 1.30),
  'weather_multipliers', JSON_OBJECT('pre_season_planning', 1.00, 'flowering_excess_rain', 0.70, 'flowering_favorable', 1.10, 'fruit_development_drought', 0.75, 'pre_harvest_typhoon_min', 0.60, 'pre_harvest_typhoon_max', 0.80)
 ),
 NOW(), NOW());

-- ---------- Crops ----------
INSERT INTO crops (id, crop_category_id, crop_variety_id, calculation_model_id, scientific_name, local_name, family, crop_type, harvest_model, growth_habit, life_cycle, description, image_path, is_active, created_at, updated_at) VALUES
(1, 1, 1, 1, 'Mangifera indica', 'Mangga', 'Anacardiaceae', 'fruit', 'periodic_harvest', 'tree', 'perennial', 'Carabao mango, a major tropical fruit crop in the Philippines.', NULL, 1, NOW(), NOW()),
(2, 1, 2, 3, 'Musa acuminata', 'Saging', 'Musaceae', 'fruit', 'continuous', 'herb', 'perennial', 'A staple fruit crop with year-round harvest potential.', NULL, 1, NOW(), NOW()),
(3, 2, NULL, 4, 'Manihot esculenta', 'Kamoteng Kahoy', 'Euphorbiaceae', 'root', 'one_time', 'shrub', 'annual', 'A root crop commonly grown for food and processing.', NULL, 1, NOW(), NOW()),
(4, 1, 3, 1, 'Mangifera indica', 'Manggang Pico', 'Anacardiaceae', 'fruit', 'periodic_harvest', 'tree', 'perennial', 'Pico mango crop record.', NULL, 1, NOW(), NOW()),
(5, 1, 4, 1, 'Mangifera indica', 'Manggang Katchamita', 'Anacardiaceae', 'fruit', 'periodic_harvest', 'tree', 'perennial', 'Katchamita/Indian mango crop record.', NULL, 1, NOW(), NOW()),
(6, 1, 5, 1, 'Mangifera indica', 'Manggang Apple', 'Anacardiaceae', 'fruit', 'periodic_harvest', 'tree', 'perennial', 'Apple mango crop record.', NULL, 1, NOW(), NOW()),
(7, 4, NULL, 4, 'Oryza sativa', 'Palay', 'Poaceae', 'grain', 'one_time', 'grass', 'annual', 'Staple cereal crop grown in Philippine paddies.', NULL, 1, NOW(), NOW()),
(8, 4, NULL, 4, 'Zea mays', 'Mais', 'Poaceae', 'grain', 'one_time', 'grass', 'annual', 'Major grain crop for food and feed.', NULL, 1, NOW(), NOW());

-- ---------- Crop Agronomy Profiles ----------
INSERT INTO crop_agronomy_profiles (id, crop_id, days_to_maturity, years_to_first_bearing, productive_lifespan_years, row_spacing_m, plant_spacing_m, plants_per_hectare, min_yield_kg_per_plant_year, max_yield_kg_per_plant_year, min_yield_kg_per_ha, max_yield_kg_per_ha, min_temp_c, max_temp_c, min_rainfall_mm, max_rainfall_mm, min_altitude_m, max_altitude_m, soil_ph_min, soil_ph_max, soil_types, sunlight, water_requirement, planting_months, harvest_months, propagation_methods, notes) VALUES
(1, 1, 120, 3.00, 40, 10.00, 10.00, 100, 80.000, 200.000, 8000.000, 20000.000, 24.00, 30.00, 750, 2500, 0, 600, 5.50, 7.50, JSON_ARRAY('loam', 'sandy loam'), 'full_sun', 'moderate', JSON_ARRAY(5,6,7), JSON_ARRAY(3,4,5), JSON_ARRAY('grafting', 'seed'), 'Carabao mango performs best in areas with distinct dry season.'),
(2, 2, 300, 0.75, 5, 3.00, 2.00, 1666, 15.000, 30.000, 25000.000, 50000.000, 25.00, 32.00, 1200, 2500, 0, 1200, 5.50, 7.00, JSON_ARRAY('loam', 'clay loam'), 'full_sun', 'high', JSON_ARRAY(1,2,3,4,5,6,7,8,9,10,11,12), JSON_ARRAY(1,2,3,4,5,6,7,8,9,10,11,12), JSON_ARRAY('sucker', 'tissue culture'), 'Lakatan banana prefers well-drained fertile soil and regular moisture.'),
(3, 3, 300, NULL, 1, 1.00, 0.75, 13333, 1.500, 4.000, 20000.000, 40000.000, 25.00, 29.00, 1000, 1500, 0, 1000, 5.50, 6.50, JSON_ARRAY('sandy loam', 'loam'), 'full_sun', 'moderate', JSON_ARRAY(5,6,7,8), JSON_ARRAY(2,3,4,5), JSON_ARRAY('stem cutting'), 'Cassava is drought-tolerant; harvest usually 8-12 months after planting.'),
(4, 7, 120, NULL, 1, 0.20, 0.20, 250000, 0.015, 0.030, 3500.000, 6000.000, 20.00, 35.00, 1000, 2000, 0, 1500, 5.50, 7.00, JSON_ARRAY('clay', 'clay loam'), 'full_sun', 'high', JSON_ARRAY(6,7,12,1), JSON_ARRAY(3,4,10,11), JSON_ARRAY('seed'), 'Typical irrigated/lowland rice yield range; adjust by season and variety.'),
(5, 8, 100, NULL, 1, 0.75, 0.25, 53000, 0.080, 0.150, 4000.000, 8000.000, 18.00, 32.00, 500, 1200, 0, 1500, 5.50, 7.50, JSON_ARRAY('loam', 'sandy loam'), 'full_sun', 'moderate', JSON_ARRAY(4,5,10,11), JSON_ARRAY(7,8,1,2), JSON_ARRAY('seed'), 'Corn yield varies by hybrid/OPV and management level.');

-- ---------- Crop Stage Templates ----------
INSERT INTO crop_stage_templates (id, crop_id, stage, sequence, default_duration_days, description) VALUES
(1, 1, 'Flower Induction', 1, 14, 'Apply flower inducer and monitor bud break.'),
(2, 1, 'Flowering', 2, 21, 'Flower development and pollination.'),
(3, 1, 'Fruit Set', 3, 30, 'Small fruit formation and early protection.'),
(4, 1, 'Fruit Development', 4, 45, 'Bagging, fertilization, and pest management.'),
(5, 1, 'Harvest', 5, 14, 'Harvesting, sorting, and packing.');

-- ---------- Pests & Diseases ----------
INSERT INTO pests_diseases (id, name, scientific_name, category, symptoms, prevention, treatment, image_path) VALUES
(1, 'Anthracnose', 'Colletotrichum gloeosporioides', 'disease', 'Black spots on leaves, flowers, and fruits.', 'Prune for airflow and apply preventive fungicide during wet periods.', 'Apply approved fungicide and remove infected plant parts.', NULL),
(2, 'Mango Hopper', 'Idioscopus clypealis', 'pest', 'Sap-sucking damage causing flower drop and sooty mold.', 'Monitor during flowering and maintain orchard sanitation.', 'Apply recommended insecticide at flowering stage.', NULL);

INSERT INTO crop_pest_disease (crop_id, pest_disease_id, severity, notes) VALUES
(1, 1, 'high', 'Common during humid conditions.'),
(1, 2, 'medium', 'Monitor closely during flowering.');

-- ---------- Management Levels ----------
INSERT INTO management_levels (id, code, name, multiplier, description) VALUES
(1, 'LOW', 'Low Management', 0.8000, 'Minimal inputs'),
(2, 'STANDARD', 'Standard Management', 1.0000, 'Recommended practice'),
(3, 'HIGH', 'High Management', 1.2000, 'Intensive management');

-- ---------- Farm Plantings ----------
INSERT INTO farm_plantings (id, branch_id, business_id, crop_id, cycle_id, management_level_id, batch_label, planting_date, initial_planted_count, current_alive_count, bearing_count, area_hectares, avg_canopy_diameter_m, management_level, management_multiplier, status, created_at, updated_at) VALUES
(1, 1, 1, 1, NULL, 2, 'LP-MANGO-2026-A', '2022-06-15', 120, 115, 100, 1.2000, 6.50, 'Standard Management', 1.0000, 'active', NOW(), NOW()),
(2, 2, 1, 2, NULL, 3, 'IP-BANANA-2026-A', '2025-01-10', 300, 290, 220, 0.8000, NULL, 'High Management', 1.2000, 'active', NOW(), NOW());

-- ---------- Cycles ----------
INSERT INTO cycles (id, farm_planting_id, crop_id, farmer_id, tree_count, total_puhunan, status, target_profit, length_days, starting_date, end_date, stage, date_from, date_to, deleted_at) VALUES
(1, 1, 1, 3, 100, 85000.00, 'harvested', 60000.00, 120, '2026-01-10', '2026-05-10', 'harvest', '2026-01-10', '2026-05-10', NULL);

UPDATE farm_plantings SET cycle_id = 1 WHERE id = 1;

-- ---------- Planting Loss Logs ----------
INSERT INTO planting_loss_logs (id, planting_id, recorded_by, pest_disease_id, loss_category, loss_date, lost_count, loss_reason, specific_issue, other_cause, action_taken, created_at) VALUES
(1, 1, 3, 1, 'disease', '2026-03-15', 3, 'Anthracnose infection', 'Fruit drop on affected trees', NULL, 'Applied fungicide and removed infected fruits.', NOW()),
(2, 1, 3, 2, 'pest', '2026-02-20', 2, 'Mango hopper infestation', 'Flower damage', NULL, 'Applied recommended insecticide.', NOW());

-- ---------- Farm Planting Yield Logs ----------
INSERT INTO farm_planting_yield_logs (id, planting_id, cycle_id, calculation_model_id, target_harvest_date, weather_multiplier, calculation_inputs, predicted_yield_kg, actual_yield_kg, quantity_harvested_kg, quantity_remaining_kg, quality_grade, harvested_at, created_at) VALUES
(1, 1, 1, 1, '2026-05-10', 0.9500, JSON_OBJECT('age_years', 4, 'variety_code', 'MANGO-CARABAO', 'base_yield_per_tree_kg', 15, 'avg_canopy_diameter_m', 6.5, 'standard_canopy_diameter_m', 6.0, 'bearing_count', 100, 'management_multiplier', 1.0, 'weather_multiplier', 0.95), 1672.396, 9500.000, 9500.000, 4200.000, 'Class A', '2026-05-08', NOW()),
(2, 1, 1, 1, '2026-05-10', 0.9500, JSON_OBJECT('age_years', 4, 'variety_code', 'MANGO-CARABAO', 'base_yield_per_tree_kg', 15, 'avg_canopy_diameter_m', 6.5, 'standard_canopy_diameter_m', 6.0, 'bearing_count', 100, 'management_multiplier', 1.0, 'weather_multiplier', 0.95), 1672.396, 9500.000, 2500.000, 2500.000, 'Class B', '2026-05-08', NOW());

-- ---------- Listings & Local Buys ----------
INSERT INTO listings (id, yield_log_id, quantity_kg, asking_price_per_kg, is_transportation_avail, status) VALUES
(1, 1, 1000.000, 58.00, 1, 'available');

INSERT INTO local_buys (id, yield_log_id, quantity, price_per_kg) VALUES
(1, 1, 300.000, 56.00);
