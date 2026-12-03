-- ============================================================
-- CropDirect Full SQL Schema (MySQL / MariaDB)
-- ============================================================

-- ---------- Users, Branches & Documents ----------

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
    email_verified_at TIMESTAMP NULL,
    phone_verified_at TIMESTAMP NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(100) NULL,
    verification VARCHAR(100) NULL,
    deleted_at TIMESTAMP NULL
);

CREATE TABLE roles (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL
);

CREATE TABLE role_user (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    business_id BIGINT UNSIGNED NULL,
    referral_code_used VARCHAR(100) NULL,
    rejection_reason TEXT NULL,
    reviewed_at TIMESTAMP NULL,
    reviewed_by BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_role_user_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_role_user_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_role_user_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uq_role_user_assignment (user_id, role_id, business_id)
);

CREATE TABLE farm_businesses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    owner_user_id BIGINT UNSIGNED NOT NULL,
    business_name VARCHAR(255) NOT NULL,
    referral_code VARCHAR(32) NULL UNIQUE,
    municipality VARCHAR(255) NULL,
    province VARCHAR(255) NULL,
    latitude DECIMAL(10, 7) NULL,
    longitude DECIMAL(10, 7) NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_farm_businesses_owner
        FOREIGN KEY (owner_user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

ALTER TABLE role_user
    ADD CONSTRAINT fk_role_user_business
    FOREIGN KEY (business_id) REFERENCES farm_businesses(id)
    ON DELETE SET NULL;

CREATE TABLE branches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    farm_business_id BIGINT UNSIGNED NOT NULL,
    owner_id BIGINT UNSIGNED NULL,
    manager_id BIGINT UNSIGNED NULL,
    name VARCHAR(255) NOT NULL,
    address VARCHAR(255) NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_branches_business
        FOREIGN KEY (farm_business_id) REFERENCES farm_businesses(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_branches_owner
        FOREIGN KEY (owner_id) REFERENCES users(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_branches_manager
        FOREIGN KEY (manager_id) REFERENCES users(id)
        ON DELETE SET NULL
);

CREATE TABLE documents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    status VARCHAR(100) NULL,
    verified_at TIMESTAMP NULL,
    CONSTRAINT fk_documents_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

-- ---------- Plants Library ----------

CREATE TABLE crop_categories (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    slug VARCHAR(255) NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL
);

CREATE TABLE crop_varieties (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    created_by BIGINT UNSIGNED NULL,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(100) NULL,
    code VARCHAR(100) NULL UNIQUE,
    description TEXT NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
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
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL
);

CREATE TABLE crops (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_category_id BIGINT UNSIGNED NULL,
    crop_variety_id BIGINT UNSIGNED NULL,
    calculation_model_id BIGINT UNSIGNED NULL,
    scientific_name VARCHAR(255) NULL,
    local_name VARCHAR(255) NULL,
    family VARCHAR(255) NULL,
    crop_type VARCHAR(100) NULL,
    harvest_model VARCHAR(100) NULL,
    growth_habit VARCHAR(100) NULL,
    life_cycle VARCHAR(100) NULL,
    description TEXT NULL,
    image_path VARCHAR(255) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_crops_category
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

-- ---------- Farm Plantings & Production Cycles ----------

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
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_plantings_branch
        FOREIGN KEY (branch_id) REFERENCES branches(id)
        ON DELETE CASCADE,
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
    business_id BIGINT UNSIGNED NULL,
    name VARCHAR(255) NOT NULL,
    role_title VARCHAR(100) NULL,
    salary DECIMAL(12, 2) NULL,
    status VARCHAR(50) NULL DEFAULT 'active',
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_workers_business FOREIGN KEY (business_id) REFERENCES farm_businesses(id) ON DELETE SET NULL
);

CREATE TABLE cycles (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    farm_planting_id BIGINT UNSIGNED NULL,
    crop_id BIGINT UNSIGNED NULL,
    farmer_id BIGINT UNSIGNED NULL,
    tree_count INT UNSIGNED NULL,
    total_puhunan DECIMAL(14, 2) NULL,
    status VARCHAR(100) NULL,
    target_profit DECIMAL(14, 2) NULL,
    length_days INT NULL,
    starting_date DATE NULL,
    end_date DATE NULL,
    stage VARCHAR(100) NULL,
    date_from DATE NULL,
    date_to DATE NULL,
    deleted_at TIMESTAMP NULL,
    CONSTRAINT fk_cycles_farm_planting
        FOREIGN KEY (farm_planting_id) REFERENCES farm_plantings(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_cycles_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_cycles_farmer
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
    estimated_duration_days INT NULL,
    actual_end_date DATE NULL,
    revisions JSON NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_prod_stages_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

CREATE TABLE cycle_crop (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    crop_id BIGINT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL DEFAULT 1,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_cycle_crop_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_cycle_crop_crop
        FOREIGN KEY (crop_id) REFERENCES crops(id)
        ON DELETE CASCADE
);

CREATE TABLE cycle_calculators (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    desired_profit DECIMAL(14, 2) NULL,
    expected_yield_kg DECIMAL(12, 3) NULL,
    target_selling_price_per_kg DECIMAL(12, 2) NULL,
    projected_roi_percentage DECIMAL(8, 2) NULL,
    created_at TIMESTAMP NULL,
    CONSTRAINT fk_cycle_calc_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

-- ---------- Losses & Yield / Harvest Stock Logs ----------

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
    created_at TIMESTAMP NULL,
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
    created_at TIMESTAMP NULL,
    CONSTRAINT fk_yield_logs_planting
        FOREIGN KEY (planting_id) REFERENCES farm_plantings(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_yield_logs_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_yield_logs_calc_model
        FOREIGN KEY (calculation_model_id) REFERENCES yield_calculation_models(id)
        ON DELETE SET NULL
);

-- ---------- Expenses, Results & Metrics ----------

CREATE TABLE expenses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    category VARCHAR(100) NULL,
    worker_id BIGINT UNSIGNED NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    expense_date DATE NULL,
    input_date TIMESTAMP NULL,
    supplier_name VARCHAR(255) NULL,
    `date` DATE NULL,
    notes TEXT NULL,
    stage VARCHAR(100) NULL,
    CONSTRAINT fk_expenses_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_expenses_worker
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
    qty DECIMAL(12, 3) NULL,
    unit_price DECIMAL(12, 2) NULL,
    total_amount DECIMAL(14, 2) NULL,
    CONSTRAINT fk_expense_items_expense
        FOREIGN KEY (expense_id) REFERENCES expenses(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_expense_items_worker
        FOREIGN KEY (worker_id) REFERENCES workers(id)
        ON DELETE SET NULL
);

CREATE TABLE results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    total_revenue DECIMAL(14, 2) NULL,
    total_transport_cost DECIMAL(14, 2) NULL,
    final_net_profit DECIMAL(14, 2) NULL,
    CONSTRAINT fk_results_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

CREATE TABLE cycle_metrics (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    cost_per_tree DECIMAL(12, 2) NULL,
    yield_per_tree_kg DECIMAL(12, 3) NULL,
    cost_per_kg DECIMAL(12, 2) NULL,
    break_even_price_per_kg DECIMAL(12, 2) NULL,
    average_selling_price_per_kg DECIMAL(12, 2) NULL,
    net_income DECIMAL(14, 2) NULL,
    net_income_per_tree DECIMAL(12, 2) NULL,
    profit_margin_percentage DECIMAL(8, 2) NULL,
    created_at TIMESTAMP NULL,
    CONSTRAINT fk_cycle_metrics_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

CREATE TABLE cycle_profit_shares (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    stakeholder_role VARCHAR(100) NULL,
    share_count INT NULL,
    percentage DECIMAL(6, 2) NULL,
    description TEXT NULL,
    created_at TIMESTAMP NULL,
    CONSTRAINT fk_profit_shares_cycle
        FOREIGN KEY (cycle_id) REFERENCES cycles(id)
        ON DELETE CASCADE
);

-- ---------- Marketplace, Deals, Deliveries & Payments ----------

CREATE TABLE local_buys (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    yield_log_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(12, 3) NOT NULL,
    price_per_kg DECIMAL(12, 2) NOT NULL,
    CONSTRAINT fk_local_buys_yield_log
        FOREIGN KEY (yield_log_id) REFERENCES farm_planting_yield_logs(id)
        ON DELETE CASCADE
);

CREATE TABLE listings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    yield_log_id BIGINT UNSIGNED NOT NULL,
    quantity_kg DECIMAL(12, 3) NOT NULL,
    asking_price_per_kg DECIMAL(12, 2) NOT NULL,
    is_transportation_avail BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(100) NULL,
    CONSTRAINT fk_listings_yield_log
        FOREIGN KEY (yield_log_id) REFERENCES farm_planting_yield_logs(id)
        ON DELETE CASCADE
);

CREATE TABLE offers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    buyer_id BIGINT UNSIGNED NOT NULL,
    listing_id BIGINT UNSIGNED NOT NULL,
    offered_price_per_kg DECIMAL(12, 2) NOT NULL,
    valid_until TIMESTAMP NULL,
    password VARCHAR(255) NULL,
    role VARCHAR(100) NULL,
    status VARCHAR(100) NULL,
    verification VARCHAR(100) NULL,
    CONSTRAINT fk_offers_buyer
        FOREIGN KEY (buyer_id) REFERENCES users(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_offers_listing
        FOREIGN KEY (listing_id) REFERENCES listings(id)
        ON DELETE CASCADE
);

CREATE TABLE deals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    offer_id BIGINT UNSIGNED NOT NULL,
    agreed_price_per_kg DECIMAL(12, 2) NULL,
    agree_price_per_kg DECIMAL(12, 2) NULL,
    delivery_date DATE NULL,
    status VARCHAR(100) NULL,
    cancellation_reason TEXT NULL,
    return_reason TEXT NULL,
    due_date DATE NULL,
    payment_terms VARCHAR(255) NULL,
    collect_on_delivery BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_deals_offer
        FOREIGN KEY (offer_id) REFERENCES offers(id)
        ON DELETE CASCADE
);

CREATE TABLE adjustments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    original_price DECIMAL(12, 2) NULL,
    revised_price DECIMAL(12, 2) NULL,
    reason TEXT NULL,
    CONSTRAINT fk_adjustments_deal
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE CASCADE
);

CREATE TABLE deal_inspections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    arrival_date DATE NULL,
    inspection_status VARCHAR(100) NULL,
    accepted BOOLEAN NULL,
    status VARCHAR(100) NULL,
    reason TEXT NULL,
    damaged_kg DECIMAL(12, 3) NULL,
    missing_kg DECIMAL(12, 3) NULL,
    deduction_reason TEXT NULL,
    CONSTRAINT fk_deal_inspections_deal
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE CASCADE
);

CREATE TABLE deal_deliveries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    trip_number INT NULL,
    quantity_kg DECIMAL(12, 3) NULL,
    vehicle VARCHAR(255) NULL,
    driver VARCHAR(255) NULL,
    departure_date DATE NULL,
    arrival_date DATE NULL,
    status VARCHAR(100) NULL,
    inspection_status VARCHAR(100) NULL,
    accepted BOOLEAN NULL,
    reason TEXT NULL,
    notes TEXT NULL,
    damaged_kg DECIMAL(12, 3) NULL,
    missing_kg DECIMAL(12, 3) NULL,
    deduction_reason TEXT NULL,
    replaces_delivery_id BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_deal_deliveries_deal
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE CASCADE,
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
    paid_at TIMESTAMP NULL,
    payment_status VARCHAR(100) NULL,
    currency VARCHAR(16) NULL,
    payrex_checkout_id VARCHAR(255) NULL UNIQUE,
    payrex_payment_intent_id VARCHAR(255) NULL,
    payrex_payment_id VARCHAR(255) NULL,
    payrex_status VARCHAR(100) NULL,
    failure_reason TEXT NULL,
    proof_path VARCHAR(255) NULL,
    proof_name VARCHAR(255) NULL,
    proof_mime VARCHAR(100) NULL,
    proof_uploaded_at TIMESTAMP NULL,
    CONSTRAINT fk_payments_deal
        FOREIGN KEY (deal_id_local_id) REFERENCES deals(id)
        ON DELETE CASCADE
);

CREATE TABLE deal_installments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    payment_id BIGINT UNSIGNED NULL,
    installment_number INT NOT NULL DEFAULT 1,
    label VARCHAR(255) NULL,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    paid_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    due_date DATE NULL,
    status VARCHAR(100) NULL,
    paid_at TIMESTAMP NULL,
    notes TEXT NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_installments_deal
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_installments_payment
        FOREIGN KEY (payment_id) REFERENCES payments(id)
        ON DELETE SET NULL
);

CREATE TABLE refunds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL UNIQUE,
    amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(100) NULL,
    reason TEXT NULL,
    requested_at TIMESTAMP NULL,
    refunded_at TIMESTAMP NULL,
    refund_note TEXT NULL,
    payrex_refund_id VARCHAR(255) NULL UNIQUE,
    payrex_status VARCHAR(100) NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_refunds_deal
        FOREIGN KEY (deal_id) REFERENCES deals(id)
        ON DELETE CASCADE
);

CREATE TABLE payrex_events (
    id VARCHAR(255) PRIMARY KEY,
    type VARCHAR(255) NOT NULL,
    payload LONGTEXT NULL,
    processed_at TIMESTAMP NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL
);

-- ---------- Messaging ----------

CREATE TABLE chats (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    from_id BIGINT UNSIGNED NOT NULL,
    to_id BIGINT UNSIGNED NOT NULL,
    messages TEXT NULL,
    time_stamp TIMESTAMP NULL,
    seen BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(100) NULL,
    CONSTRAINT fk_chats_from_user
        FOREIGN KEY (from_id) REFERENCES users(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_chats_to_user
        FOREIGN KEY (to_id) REFERENCES users(id)
        ON DELETE CASCADE
);
-- ---------- Crop Market Prices ----------

CREATE TABLE crop_market_prices (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_id BIGINT UNSIGNED NULL,
    crop_variety_id BIGINT UNSIGNED NULL,
    crop_name VARCHAR(255) NOT NULL,
    variety_name VARCHAR(255) NULL,
    region VARCHAR(255) NULL,
    market VARCHAR(255) NULL,
    unit VARCHAR(50) NOT NULL DEFAULT 'kg',
    min_price DECIMAL(12,2) NULL,
    max_price DECIMAL(12,2) NULL,
    avg_price DECIMAL(12,2) NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'PHP',
    source VARCHAR(255) NULL,
    price_date DATE NULL,
    created_at TIMESTAMP NULL,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_crop_market_prices_crop FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE SET NULL,
    CONSTRAINT fk_crop_market_prices_variety FOREIGN KEY (crop_variety_id) REFERENCES crop_varieties(id) ON DELETE SET NULL
);
