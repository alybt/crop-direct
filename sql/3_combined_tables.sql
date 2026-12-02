-- ============================================================
-- CropDirect — Combined Full SQL Schema (MySQL / MariaDB)
-- Merges 1_Tables.sql (Laravel infrastructure, strict keys/indexes,
-- legacy stocks support) with 2_table.sql (farm businesses, agronomy/plant
-- library, farm_plantings, loss logs, yield logs, and wider column sizes).
-- ============================================================

-- ------------------------------------------------------------
-- Users, Farm Businesses, Branches & Documents
-- ------------------------------------------------------------

CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(255) NULL,
    middle_name VARCHAR(255) NULL,
    last_name VARCHAR(255) NULL,
    birthdate DATE NULL,
    company_name VARCHAR(255) NULL,
    business_type VARCHAR(100) NULL,
    tin_dti_number VARCHAR(100) NULL,
    street VARCHAR(255) NULL,
    barangay VARCHAR(255) NULL,
    city_municipality VARCHAR(255) NULL,
    province VARCHAR(255) NULL,
    region VARCHAR(255) NULL,
    postal_code VARCHAR(32) NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(50) NULL UNIQUE,
    email_verified_at TIMESTAMP NULL DEFAULT NULL,
    phone_verified_at TIMESTAMP NULL DEFAULT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(100) NULL,
    verification VARCHAR(100) NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE farm_businesses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    owner_user_id BIGINT UNSIGNED NOT NULL,
    business_name VARCHAR(255) NOT NULL,
    municipality VARCHAR(255) NULL,
    province VARCHAR(255) NULL,
    latitude DECIMAL(10, 7) NULL,
    longitude DECIMAL(10, 7) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_farm_businesses_owner
        FOREIGN KEY (owner_user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE TABLE branches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    farm_business_id BIGINT UNSIGNED NULL,
    owner_id BIGINT UNSIGNED NULL,
    manager_id BIGINT UNSIGNED NULL,
    name VARCHAR(255) NOT NULL,
    address VARCHAR(255) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_branches_business
        FOREIGN KEY (farm_business_id) REFERENCES farm_businesses(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_branches_owner_id
        FOREIGN KEY (owner_id) REFERENCES users(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_branches_manager_id
        FOREIGN KEY (manager_id) REFERENCES users(id)
        ON DELETE SET NULL
);

CREATE TABLE documents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    status VARCHAR(100) NULL,
    verified_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_documents_user_id
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- Framework Auth, Cache & Queue Tables (Laravel defaults)
-- ------------------------------------------------------------

CREATE TABLE password_reset_tokens (
    email VARCHAR(255) PRIMARY KEY,
    token VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE sessions (
    id VARCHAR(255) PRIMARY KEY,
    user_id BIGINT UNSIGNED NULL,
    ip_address VARCHAR(45) NULL,
    user_agent TEXT NULL,
    payload LONGTEXT NOT NULL,
    last_activity INT NOT NULL,
    KEY sessions_user_id_index (user_id),
    KEY sessions_last_activity_index (last_activity)
);

CREATE TABLE personal_access_tokens (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tokenable_type VARCHAR(255) NOT NULL,
    tokenable_id BIGINT UNSIGNED NOT NULL,
    name TEXT NOT NULL,
    token VARCHAR(64) NOT NULL UNIQUE,
    abilities TEXT NULL,
    last_used_at TIMESTAMP NULL DEFAULT NULL,
    expires_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    KEY personal_access_tokens_tokenable_type_tokenable_id_index (tokenable_type, tokenable_id),
    KEY personal_access_tokens_expires_at_index (expires_at)
);

CREATE TABLE cache (
    `key` VARCHAR(255) PRIMARY KEY,
    value MEDIUMTEXT NOT NULL,
    expiration BIGINT NOT NULL,
    KEY idx_cache_expiration (expiration)
);

CREATE TABLE cache_locks (
    `key` VARCHAR(255) PRIMARY KEY,
    owner VARCHAR(255) NOT NULL,
    expiration BIGINT NOT NULL,
    KEY idx_cache_locks_expiration (expiration)
);

CREATE TABLE jobs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    queue VARCHAR(255) NOT NULL,
    payload LONGTEXT NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL,
    reserved_at INT UNSIGNED NULL DEFAULT NULL,
    available_at INT UNSIGNED NOT NULL,
    created_at INT UNSIGNED NOT NULL,
    KEY idx_jobs_queue (queue)
);

CREATE TABLE job_batches (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    total_jobs INT NOT NULL,
    pending_jobs INT NOT NULL,
    failed_jobs INT NOT NULL,
    failed_job_ids LONGTEXT NOT NULL,
    options MEDIUMTEXT NULL DEFAULT NULL,
    cancelled_at INT NULL DEFAULT NULL,
    created_at INT NOT NULL,
    finished_at INT NULL DEFAULT NULL
);

CREATE TABLE failed_jobs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid VARCHAR(255) NOT NULL UNIQUE,
    connection VARCHAR(255) NOT NULL,
    queue VARCHAR(255) NOT NULL,
    payload LONGTEXT NOT NULL,
    exception LONGTEXT NOT NULL,
    failed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_failed_jobs_connection_queue_failed_at (connection, queue, failed_at)
);

-- ------------------------------------------------------------
-- Plants Library & Agronomy
-- ------------------------------------------------------------

CREATE TABLE crop_categories (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    slug VARCHAR(255) NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE crop_varieties (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    created_by BIGINT UNSIGNED NULL,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(100) NULL UNIQUE,
    description TEXT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_crop_varieties_created_by
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE SET NULL
);

CREATE TABLE yield_calculation_models (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    required_inputs JSON NULL,
    formula_config JSON NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE crops (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_name VARCHAR(255) NOT NULL,
    crop_category_id BIGINT UNSIGNED NULL DEFAULT NULL,
    crop_variety_id BIGINT UNSIGNED NULL DEFAULT NULL,
    calculation_model_id BIGINT UNSIGNED NULL DEFAULT NULL,
    scientific_name VARCHAR(255) NULL DEFAULT NULL,
    local_name VARCHAR(255) NULL DEFAULT NULL,
    family VARCHAR(255) NULL DEFAULT NULL,
    crop_type VARCHAR(100) NULL DEFAULT 'other',
    harvest_model VARCHAR(100) NULL DEFAULT 'periodic_harvest',
    growth_habit VARCHAR(100) NULL DEFAULT NULL,
    life_cycle VARCHAR(100) NULL DEFAULT NULL,
    description TEXT NULL,
    image_path VARCHAR(255) NULL DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_crops_crop_category_id
        FOREIGN KEY (crop_category_id) REFERENCES crop_categories(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_crops_variety
        FOREIGN KEY (crop_variety_id) REFERENCES crop_varieties(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_crops_calc_model
        FOREIGN KEY (calculation_model_id) REFERENCES yield_calculation_models(id)
        ON DELETE SET NULL
);

CREATE TABLE crop_agronomy_profiles (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_id BIGINT UNSIGNED NOT NULL UNIQUE,
    days_to_maturity INT NULL,
    years_to_first_bearing DECIMAL(6, 2) NULL,
    productive_lifespan_years INT NULL,
    row_spacing_m DECIMAL(8, 2) NULL,
    plant_spacing_m DECIMAL(8, 2) NULL,
    plants_per_hectare INT NULL,
    min_yield_kg_per_plant_year DECIMAL(10, 3) NULL,
    max_yield_kg_per_plant_year DECIMAL(10, 3) NULL,
    min_yield_kg_per_ha DECIMAL(12, 3) NULL,
    max_yield_kg_per_ha DECIMAL(12, 3) NULL,
    min_temp_c DECIMAL(5, 2) NULL,
    max_temp_c DECIMAL(5, 2) NULL,
    min_rainfall_mm INT NULL,
    max_rainfall_mm INT NULL,
    min_altitude_m INT NULL,
    max_altitude_m INT NULL,
    soil_ph_min DECIMAL(4, 2) NULL,
    soil_ph_max DECIMAL(4, 2) NULL,
    soil_types JSON NULL,
    sunlight VARCHAR(100) NULL,
    water_requirement VARCHAR(100) NULL,
    planting_months JSON NULL,
    harvest_months JSON NULL,
    propagation_methods JSON NULL,
    notes TEXT NULL,
    CONSTRAINT fk_agronomy_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE CASCADE
);

CREATE TABLE crop_stage_templates (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_id BIGINT UNSIGNED NOT NULL,
    stage VARCHAR(255) NOT NULL,
    sequence INT NOT NULL DEFAULT 1,
    default_duration_days INT NULL,
    description TEXT NULL,
    CONSTRAINT fk_stage_templates_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE CASCADE
);

CREATE TABLE pests_diseases (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    scientific_name VARCHAR(255) NULL,
    category VARCHAR(100) NULL,
    symptoms TEXT NULL,
    prevention TEXT NULL,
    treatment TEXT NULL,
    image_path VARCHAR(255) NULL
);

CREATE TABLE crop_pest_disease (
    crop_id BIGINT UNSIGNED NOT NULL,
    pest_disease_id BIGINT UNSIGNED NOT NULL,
    severity VARCHAR(100) NULL,
    notes TEXT NULL,
    PRIMARY KEY (crop_id, pest_disease_id),
    CONSTRAINT fk_cpd_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_cpd_pest_disease
        FOREIGN KEY (pest_disease_id) REFERENCES pests_diseases(id)
        ON DELETE CASCADE
);

CREATE TABLE management_levels (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    multiplier DECIMAL(8, 4) NOT NULL DEFAULT 1.0000,
    description VARCHAR(255) NULL
);

-- ------------------------------------------------------------
-- Farm Plantings, Workers & Production Cycles
-- ------------------------------------------------------------

CREATE TABLE farm_plantings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    branch_id BIGINT UNSIGNED NOT NULL,
    business_id BIGINT UNSIGNED NULL,
    crop_id BIGINT UNSIGNED NOT NULL,
    cycle_id BIGINT UNSIGNED NULL,
    management_level_id BIGINT UNSIGNED NULL,
    batch_label VARCHAR(255) NULL,
    planting_date DATE NULL,
    initial_planted_count INT UNSIGNED NOT NULL DEFAULT 0,
    current_alive_count INT UNSIGNED NOT NULL DEFAULT 0,
    bearing_count INT UNSIGNED NOT NULL DEFAULT 0,
    area_hectares DECIMAL(10, 4) NULL,
    avg_canopy_diameter_m DECIMAL(8, 2) NULL,
    management_level VARCHAR(100) NULL,
    management_multiplier DECIMAL(8, 4) NULL,
    status VARCHAR(100) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_plantings_branch
        FOREIGN KEY (branch_id) REFERENCES branches(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_plantings_business
        FOREIGN KEY (business_id) REFERENCES farm_businesses(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_plantings_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_plantings_management_level
        FOREIGN KEY (management_level_id) REFERENCES management_levels(id)
        ON DELETE SET NULL
);

CREATE TABLE workers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    salary DECIMAL(12, 2) NULL
);

CREATE TABLE cycles (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    farm_planting_id BIGINT UNSIGNED NULL,
    crop_id BIGINT UNSIGNED NULL,
    farmer_id BIGINT UNSIGNED NULL,
    tree_count INT UNSIGNED NULL DEFAULT NULL,
    total_puhunan DECIMAL(14, 2) NULL DEFAULT NULL,
    status VARCHAR(100) NULL,
    target_profit DECIMAL(14, 2) NULL DEFAULT 0.00,
    length_days INT NULL,
    starting_date DATE NULL,
    end_date DATE NULL,
    stage VARCHAR(100) NULL,
    date_from DATE NULL,
    date_to DATE NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_cycles_farm_planting
        FOREIGN KEY (farm_planting_id) REFERENCES farm_plantings(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_cycles_crop_id
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_cycles_farmer_id
        FOREIGN KEY (farmer_id) REFERENCES users(id)
        ON DELETE SET NULL
);

ALTER TABLE farm_plantings
    ADD CONSTRAINT fk_plantings_cycle
    FOREIGN KEY (cycle_id) REFERENCES cycles(id)
    ON DELETE SET NULL;

CREATE TABLE production_stages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    stage VARCHAR(255) NOT NULL,
    start_date DATE NULL,
    estimated_duration_days INT UNSIGNED NULL,
    actual_end_date DATE NULL,
    revisions JSON NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_production_stages_cycle_stage (cycle_id, stage),
    CONSTRAINT fk_production_stages_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

/*
 * One production cycle can carry several crops. Each row holds the tree/plant
 * quantity for that crop; legacy cycles.crop_id/tree_count remain supported.
 */
CREATE TABLE cycle_crop (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    crop_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NULL DEFAULT 1,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_cycle_crop_cycle_crop (cycle_id, crop_id),
    CONSTRAINT fk_cycle_crop_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_cycle_crop_crop_id
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE RESTRICT
);

CREATE TABLE cycle_calculators (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    desired_profit DECIMAL(14, 2) NULL DEFAULT 0.00,
    expected_yield_kg DECIMAL(12, 3) NULL DEFAULT NULL,
    target_selling_price_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    projected_roi_percentage DECIMAL(8, 2) NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_calculators_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

-- ------------------------------------------------------------
-- Losses, Yield / Harvest Stock Logs & Legacy Stocks
-- ------------------------------------------------------------

CREATE TABLE planting_loss_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    planting_id BIGINT UNSIGNED NOT NULL,
    recorded_by BIGINT UNSIGNED NULL,
    pest_disease_id BIGINT UNSIGNED NULL,
    loss_category VARCHAR(100) NOT NULL DEFAULT 'other',
    loss_date DATE NOT NULL,
    lost_count INT UNSIGNED NOT NULL DEFAULT 0,
    loss_reason VARCHAR(255) NULL,
    specific_issue VARCHAR(255) NULL,
    other_cause VARCHAR(255) NULL,
    action_taken TEXT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_loss_logs_planting
        FOREIGN KEY (planting_id) REFERENCES farm_plantings(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_loss_logs_recorded_by
        FOREIGN KEY (recorded_by) REFERENCES users(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_loss_logs_pest_disease
        FOREIGN KEY (pest_disease_id) REFERENCES pests_diseases(id)
        ON DELETE SET NULL
);

CREATE TABLE farm_planting_yield_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    planting_id BIGINT UNSIGNED NOT NULL,
    cycle_id BIGINT UNSIGNED NULL,
    calculation_model_id BIGINT UNSIGNED NULL,
    target_harvest_date DATE NULL,
    weather_multiplier DECIMAL(8, 4) NULL,
    calculation_inputs JSON NULL,
    predicted_yield_kg DECIMAL(12, 3) NULL,
    actual_yield_kg DECIMAL(12, 3) NULL,
    quantity_harvested_kg DECIMAL(12, 3) NULL,
    quantity_remaining_kg DECIMAL(12, 3) NULL,
    quality_grade VARCHAR(100) NULL,
    harvested_at DATE NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_yield_logs_planting
        FOREIGN KEY (planting_id) REFERENCES farm_plantings(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_yield_logs_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_yield_logs_calc_model
        FOREIGN KEY (calculation_model_id) REFERENCES yield_calculation_models(id)
        ON DELETE SET NULL
);

CREATE TABLE stocks (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    quantity_harvested_kg DECIMAL(12, 3) NULL DEFAULT NULL,
    quantity_remaining_kg DECIMAL(12, 3) NULL DEFAULT NULL,
    quality_grade VARCHAR(100) NULL,
    CONSTRAINT fk_stocks_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Expenses, Results, Performance Metrics & Profit Shares
-- ------------------------------------------------------------

CREATE TABLE expenses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    category VARCHAR(100) NULL,
    worker_id BIGINT UNSIGNED NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    expense_date DATE NULL,
    input_date TIMESTAMP NULL DEFAULT NULL,
    supplier_name VARCHAR(255) NULL,
    `date` DATE NULL,
    notes TEXT NULL,
    stage VARCHAR(100) NULL,
    CONSTRAINT fk_expenses_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_expenses_worker_id
        FOREIGN KEY (worker_id) REFERENCES workers(id)
        ON DELETE SET NULL
);

CREATE TABLE expense_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    expense_id BIGINT UNSIGNED NOT NULL,
    worker_id BIGINT UNSIGNED NULL,
    expense_date DATE NULL,
    category VARCHAR(100) NULL,
    description TEXT NULL,
    qty DECIMAL(12, 3) NULL DEFAULT 1.000,
    unit_price DECIMAL(12, 2) NULL DEFAULT 0.00,
    total_amount DECIMAL(14, 2) NULL DEFAULT 0.00,
    CONSTRAINT fk_expense_items_expense_id
        FOREIGN KEY (expense_id) REFERENCES expenses(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_expense_items_worker_id
        FOREIGN KEY (worker_id) REFERENCES workers(id)
        ON DELETE SET NULL
);

CREATE TABLE results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    total_revenue DECIMAL(14, 2) NULL DEFAULT NULL,
    total_transport_cost DECIMAL(14, 2) NULL DEFAULT NULL,
    final_net_profit DECIMAL(14, 2) NULL DEFAULT NULL,
    CONSTRAINT fk_results_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE RESTRICT
);

CREATE TABLE cycle_metrics (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    cost_per_tree DECIMAL(12, 2) NULL DEFAULT NULL,
    yield_per_tree_kg DECIMAL(12, 3) NULL DEFAULT NULL,
    cost_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    break_even_price_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    average_selling_price_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    net_income DECIMAL(14, 2) NULL DEFAULT NULL,
    net_income_per_tree DECIMAL(12, 2) NULL DEFAULT NULL,
    profit_margin_percentage DECIMAL(8, 2) NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_metrics_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE RESTRICT
);

CREATE TABLE cycle_profit_shares (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    stakeholder_role VARCHAR(150) NULL,
    share_count INT NULL DEFAULT NULL,
    percentage DECIMAL(6, 2) NULL,
    description TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_profit_shares_cycle_id
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Local Sales & Marketplace
-- (Supports both legacy stock_id and new yield_log_id)
-- ------------------------------------------------------------

CREATE TABLE local_buys (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stock_id BIGINT UNSIGNED NULL,
    yield_log_id BIGINT UNSIGNED NULL,
    quantity DECIMAL(12, 3) NOT NULL,
    price_per_kg DECIMAL(12, 2) NOT NULL,
    CONSTRAINT fk_local_buys_stock_id
        FOREIGN KEY (stock_id) REFERENCES stocks(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_local_buys_yield_log
        FOREIGN KEY (yield_log_id) REFERENCES farm_planting_yield_logs(id)
        ON DELETE RESTRICT
);

CREATE TABLE listings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stock_id BIGINT UNSIGNED NULL,
    yield_log_id BIGINT UNSIGNED NULL,
    quantity_kg DECIMAL(12, 3) NOT NULL,
    asking_price_per_kg DECIMAL(12, 2) NOT NULL,
    is_transportation_avail BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(100) NULL,
    CONSTRAINT fk_listings_stock_id
        FOREIGN KEY (stock_id) REFERENCES stocks(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_listings_yield_log
        FOREIGN KEY (yield_log_id) REFERENCES farm_planting_yield_logs(id)
        ON DELETE RESTRICT
);

CREATE TABLE offers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    buyer_id BIGINT UNSIGNED NOT NULL,
    listing_id BIGINT UNSIGNED NOT NULL,
    offered_price_per_kg DECIMAL(12, 2) NOT NULL,
    valid_until TIMESTAMP NULL DEFAULT NULL,
    password VARCHAR(255) NULL,
    role VARCHAR(100) NULL,
    status VARCHAR(100) NULL,
    verification VARCHAR(100) NULL,
    CONSTRAINT fk_offers_buyer_id
        FOREIGN KEY (buyer_id) REFERENCES users(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_offers_listing_id
        FOREIGN KEY (listing_id) REFERENCES listings(id)
        ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Deals, Split Deliveries, Inspections, Adjustments & Payments
-- ------------------------------------------------------------

CREATE TABLE deals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    offer_id BIGINT UNSIGNED NOT NULL,
    agreed_price_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    agree_price_per_kg DECIMAL(12, 2) NULL DEFAULT NULL,
    delivery_date DATE NULL,
    status VARCHAR(100) NULL,
    cancellation_reason TEXT NULL,
    return_reason TEXT NULL,
    due_date DATE NULL,
    payment_terms VARCHAR(255) NULL DEFAULT NULL,
    collect_on_delivery BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_deals_offer_id
        FOREIGN KEY (offer_id) REFERENCES offers(id)
        ON DELETE RESTRICT
);

CREATE TABLE adjustments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    original_price DECIMAL(12, 2) NULL DEFAULT NULL,
    revised_price DECIMAL(12, 2) NULL DEFAULT NULL,
    reason TEXT NULL,
    CONSTRAINT fk_adjustments_deal_id
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE RESTRICT
);

CREATE TABLE deal_inspections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    arrival_date DATE NULL,
    inspection_status VARCHAR(100) NULL,
    accepted BOOLEAN NULL,
    status VARCHAR(100) NULL,
    reason TEXT NULL,
    damaged_kg DECIMAL(12, 3) NULL DEFAULT 0.000,
    missing_kg DECIMAL(12, 3) NULL DEFAULT 0.000,
    deduction_reason TEXT NULL,
    CONSTRAINT fk_deal_inspections_deal_id
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE RESTRICT
);

/*
 * One deal can be carried by several vehicles/trips. Each row is part of the
 * ordered quantity with its own transit and inspection outcome.
 */
CREATE TABLE deal_deliveries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    trip_number INT UNSIGNED NULL,
    quantity_kg DECIMAL(12, 3) NULL,
    vehicle VARCHAR(255) NULL DEFAULT NULL,
    driver VARCHAR(255) NULL DEFAULT NULL,
    departure_date DATE NULL DEFAULT NULL,
    arrival_date DATE NULL DEFAULT NULL,
    status VARCHAR(100) NULL DEFAULT 'planned',
    inspection_status VARCHAR(100) NULL DEFAULT NULL,
    accepted BOOLEAN NULL DEFAULT NULL,
    reason TEXT NULL,
    notes TEXT NULL,
    damaged_kg DECIMAL(12, 3) NULL DEFAULT 0.000,
    missing_kg DECIMAL(12, 3) NULL DEFAULT 0.000,
    deduction_reason TEXT NULL,
    replaces_delivery_id BIGINT UNSIGNED NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_deal_deliveries_deal_trip (deal_id, trip_number),
    KEY idx_deal_deliveries_replaces (replaces_delivery_id),
    CONSTRAINT fk_deal_deliveries_deal_id
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_deal_deliveries_replaces
        FOREIGN KEY (replaces_delivery_id) REFERENCES deal_deliveries(id)
        ON DELETE SET NULL
);

CREATE TABLE payments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id_local_id BIGINT UNSIGNED NOT NULL,
    payment_type VARCHAR(100) NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    paid_in VARCHAR(100) NULL,
    paid_at TIMESTAMP NULL DEFAULT NULL,
    payment_status VARCHAR(100) NULL DEFAULT NULL,
    currency VARCHAR(16) NULL DEFAULT NULL,
    payrex_checkout_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_payment_intent_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_payment_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_status VARCHAR(100) NULL DEFAULT NULL,
    failure_reason TEXT NULL,
    proof_path VARCHAR(255) NULL DEFAULT NULL,
    proof_name VARCHAR(255) NULL DEFAULT NULL,
    proof_mime VARCHAR(100) NULL DEFAULT NULL,
    proof_uploaded_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_payments_payrex_checkout_id (payrex_checkout_id),
    KEY idx_payments_payrex_payment_intent_id (payrex_payment_intent_id),
    KEY idx_payments_payrex_payment_id (payrex_payment_id),
    CONSTRAINT fk_payments_deal_id
        FOREIGN KEY (deal_id_local_id) REFERENCES deals(id)
        ON DELETE RESTRICT
);

/*
 * A buyer may owe part of a deal ("utang"). Each installment is one scheduled
 * slice of that balance with its own deadline and partial-payment progress.
 */
CREATE TABLE deal_installments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    payment_id BIGINT UNSIGNED NULL DEFAULT NULL,
    installment_number INT UNSIGNED NOT NULL DEFAULT 1,
    label VARCHAR(255) NULL DEFAULT NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    paid_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    due_date DATE NULL DEFAULT NULL,
    status VARCHAR(100) NULL DEFAULT 'pending',
    paid_at TIMESTAMP NULL DEFAULT NULL,
    notes TEXT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_deal_installments_deal_number (deal_id, installment_number),
    CONSTRAINT fk_deal_installments_deal_id
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_deal_installments_payment_id
        FOREIGN KEY (payment_id) REFERENCES payments(id)
        ON DELETE SET NULL
);

-- ------------------------------------------------------------
-- Refunds & PayRex Webhook Events
-- ------------------------------------------------------------

CREATE TABLE refunds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(100) NULL DEFAULT 'requested',
    reason TEXT NULL,
    requested_at TIMESTAMP NULL DEFAULT NULL,
    refunded_at TIMESTAMP NULL DEFAULT NULL,
    refund_note TEXT NULL,
    payrex_refund_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_status VARCHAR(100) NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_refunds_deal_id (deal_id),
    UNIQUE KEY uq_refunds_payrex_refund_id (payrex_refund_id),
    CONSTRAINT fk_refunds_deal_id
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE RESTRICT
);

CREATE TABLE payrex_events (
    id VARCHAR(255) PRIMARY KEY,
    type VARCHAR(255) NOT NULL,
    payload LONGTEXT NULL,
    processed_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL
);

-- ------------------------------------------------------------
-- Messaging
-- ------------------------------------------------------------

CREATE TABLE chats (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    from_id BIGINT UNSIGNED NOT NULL,
    to_id BIGINT UNSIGNED NOT NULL,
    messages TEXT NULL,
    time_stamp TIMESTAMP NULL DEFAULT NULL,
    seen BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(100) NULL,
    CONSTRAINT fk_chats_from_id
        FOREIGN KEY (from_id) REFERENCES users(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_chats_to_id
        FOREIGN KEY (to_id) REFERENCES users(id)
        ON DELETE RESTRICT
);
