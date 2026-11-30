-- ============================================================
-- CropDirect — Updated Raw Reference Schema (MySQL / MariaDB)
-- Synchronized with updated ER Diagram, metrics, profit shares, and payments.
-- Table/column list matches the current Laravel migrations (including refund options).
-- ER diagram: 1_Tables.mmd
-- ============================================================

CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    middle_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NOT NULL,
    birthdate DATE NULL,
    company_name VARCHAR(150) NULL,
    business_type VARCHAR(100) NULL,
    tin_dti_number VARCHAR(100) NULL,
    street VARCHAR(255) NULL,
    barangay VARCHAR(100) NULL,
    city_municipality VARCHAR(100) NULL,
    province VARCHAR(100) NULL,
    region VARCHAR(100) NULL,
    postal_code VARCHAR(20) NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(20) NULL UNIQUE,
    email_verified_at TIMESTAMP NULL DEFAULT NULL,
    phone_verified_at TIMESTAMP NULL DEFAULT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NULL,
    verification VARCHAR(50) NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE branches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT UNSIGNED NOT NULL,
    manager_id BIGINT UNSIGNED NULL,
    name VARCHAR(150) NOT NULL,
    address VARCHAR(255) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_branches_owner_id FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_branches_manager_id FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL
);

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

-- ------------------------------------------------------------
-- Framework cache and queue tables (Laravel defaults)
-- ------------------------------------------------------------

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

CREATE TABLE documents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NULL,
    verified_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_documents_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Farm setup
-- ------------------------------------------------------------

CREATE TABLE crop_categories (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL
);

CREATE TABLE crops (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_name VARCHAR(100) NOT NULL,
    crop_category_id BIGINT UNSIGNED NULL DEFAULT NULL,
    scientific_name VARCHAR(150) NULL DEFAULT NULL,
    crop_type VARCHAR(50) NOT NULL DEFAULT 'other',
    harvest_model VARCHAR(50) NOT NULL DEFAULT 'periodic_harvest',
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_crops_crop_category_id FOREIGN KEY (crop_category_id) REFERENCES crop_categories(id) ON DELETE SET NULL
);

CREATE TABLE workers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    salary DECIMAL(10, 2) NULL
);

CREATE TABLE cycles (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_id BIGINT UNSIGNED NOT NULL,
    farmer_id BIGINT UNSIGNED NOT NULL,
    tree_count INT NULL DEFAULT NULL,
    total_puhunan DECIMAL(12, 2) NULL DEFAULT NULL,
    status VARCHAR(50) NULL,
    target_profit DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    length_days INT NULL,
    starting_date DATE NULL,
    end_date DATE NULL,
    stage VARCHAR(50) NULL,
    date_from DATE NULL,
    date_to DATE NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_cycles_crop_id FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE RESTRICT,
    CONSTRAINT fk_cycles_farmer_id FOREIGN KEY (farmer_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE production_stages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    stage VARCHAR(50) NOT NULL,
    start_date DATE NOT NULL,
    estimated_duration_days INT UNSIGNED NOT NULL,
    actual_end_date DATE NULL,
    revisions JSON NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_production_stages_cycle_stage (cycle_id, stage),
    CONSTRAINT fk_production_stages_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE CASCADE
);

/*
 * One production cycle can carry several crops. Each row holds the tree/plant
 * quantity for that crop; the legacy cycles.crop_id/tree_count stay in place.
 */
CREATE TABLE cycle_crop (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    crop_id BIGINT UNSIGNED NOT NULL,
    quantity INT NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_cycle_crop_cycle_crop (cycle_id, crop_id),
    CONSTRAINT fk_cycle_crop_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE CASCADE,
    CONSTRAINT fk_cycle_crop_crop_id FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE RESTRICT
);

CREATE TABLE cycle_calculators (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    desired_profit DECIMAL(12, 2) NULL DEFAULT 0.00,
    expected_yield_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    target_selling_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    projected_roi_percentage DECIMAL(5, 2) NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_calculators_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Expenses, results and performance metrics
-- ------------------------------------------------------------

CREATE TABLE expenses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    category VARCHAR(100) NULL,
    worker_id BIGINT UNSIGNED NULL,
    amount DECIMAL(10, 2) NOT NULL,
    expense_date DATE NULL,
    input_date TIMESTAMP NULL DEFAULT NULL,
    supplier_name VARCHAR(150) NULL,
    date DATE NULL,
    notes TEXT NULL,
    stage VARCHAR(50) NULL,
    CONSTRAINT fk_expenses_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT,
    CONSTRAINT fk_expenses_worker_id FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE SET NULL
);

CREATE TABLE expense_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    expense_id BIGINT UNSIGNED NOT NULL,
    worker_id BIGINT UNSIGNED NULL,
    expense_date DATE NULL,
    category VARCHAR(100) NULL,
    description TEXT NULL,
    qty DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
    unit_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT fk_expense_items_expense_id FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    CONSTRAINT fk_expense_items_worker_id FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE SET NULL
);

CREATE TABLE results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    total_revenue DECIMAL(12, 2) NULL DEFAULT NULL,
    total_transport_cost DECIMAL(10, 2) NULL DEFAULT NULL,
    final_net_profit DECIMAL(12, 2) NULL DEFAULT NULL,
    CONSTRAINT fk_results_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
);

CREATE TABLE cycle_metrics (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    cost_per_tree DECIMAL(10, 2) NULL DEFAULT NULL,
    yield_per_tree_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    cost_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    break_even_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    average_selling_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    net_income DECIMAL(12, 2) NULL DEFAULT NULL,
    net_income_per_tree DECIMAL(10, 2) NULL DEFAULT NULL,
    profit_margin_percentage DECIMAL(5, 2) NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_metrics_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
);

-- New Table for Cycle Profit-Sharing Breakdown
CREATE TABLE cycle_profit_shares (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    stakeholder_role VARCHAR(150) NOT NULL,               -- e.g., 'Tree owner', 'Spray team + financier (combined)'
    share_count INT NULL DEFAULT NULL,                    -- e.g., 1 or 4
    percentage DECIMAL(5, 2) NOT NULL,                    -- e.g., 20.00 or 80.00
    description TEXT NULL,                                -- e.g., 'Owner of the tree' or 'Divided among booked shares...'
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cycle_profit_shares_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Harvest, local sales and marketplace
-- ------------------------------------------------------------

CREATE TABLE stocks (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    quantity_harvested_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    quantity_remaining_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    quality_grade VARCHAR(50) NULL,
    CONSTRAINT fk_stocks_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
);

CREATE TABLE local_buys (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stock_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(10, 2) NULL DEFAULT NULL,
    price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    CONSTRAINT fk_local_buys_stock_id FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE RESTRICT
);

CREATE TABLE listings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stock_id BIGINT UNSIGNED NOT NULL,
    quantity_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    asking_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    is_transportation_avail BOOLEAN NULL,
    status VARCHAR(50) NULL,
    CONSTRAINT fk_listings_stock_id FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE RESTRICT
);

CREATE TABLE offers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    buyer_id BIGINT UNSIGNED NOT NULL,
    listing_id BIGINT UNSIGNED NOT NULL,
    offered_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    valid_until TIMESTAMP NULL DEFAULT NULL,
    password VARCHAR(255) NULL,
    role VARCHAR(50) NULL,
    status VARCHAR(50) NULL,
    verification VARCHAR(50) NULL,
    CONSTRAINT fk_offers_buyer_id FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_offers_listing_id FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE RESTRICT
);

-- ------------------------------------------------------------
-- Deals, split deliveries, inspections, adjustments and payments
-- ------------------------------------------------------------

CREATE TABLE deals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    offer_id BIGINT UNSIGNED NOT NULL,
    agreed_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    agree_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    delivery_date DATE NULL,
    status VARCHAR(50) NULL,
    cancellation_reason TEXT NULL,
    return_reason TEXT NULL,
    due_date DATE NULL,
    payment_terms VARCHAR(200) NULL DEFAULT NULL,
    collect_on_delivery BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_deals_offer_id FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE RESTRICT
);

CREATE TABLE adjustments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    original_price DECIMAL(10, 2) NULL DEFAULT NULL,
    revised_price DECIMAL(10, 2) NULL DEFAULT NULL,
    reason TEXT NULL,
    CONSTRAINT fk_adjustments_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT
);

CREATE TABLE deal_inspections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    arrival_date DATE NULL,
    inspection_status VARCHAR(50) NULL,
    accepted BOOLEAN NULL,
    status VARCHAR(50) NULL,
    reason TEXT NULL,
    damaged_kg DECIMAL(10, 2) NOT NULL DEFAULT 0,
    missing_kg DECIMAL(10, 2) NOT NULL DEFAULT 0,
    deduction_reason TEXT NULL,
    CONSTRAINT fk_deal_inspections_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT
);

/*
 * One deal can be carried by several vehicles/trips. Each row is part of the
 * ordered quantity with its own transit and inspection outcome.
 */
CREATE TABLE deal_deliveries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    trip_number INT UNSIGNED NOT NULL,
    quantity_kg DECIMAL(10, 2) NOT NULL,
    vehicle VARCHAR(100) NULL DEFAULT NULL,
    driver VARCHAR(100) NULL DEFAULT NULL,
    departure_date DATE NULL DEFAULT NULL,
    arrival_date DATE NULL DEFAULT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'planned',
    inspection_status VARCHAR(50) NULL DEFAULT NULL,
    accepted BOOLEAN NULL DEFAULT NULL,
    reason TEXT NULL,
    notes TEXT NULL,
    damaged_kg DECIMAL(10, 2) NOT NULL DEFAULT 0,
    missing_kg DECIMAL(10, 2) NOT NULL DEFAULT 0,
    deduction_reason TEXT NULL,
    replaces_delivery_id BIGINT UNSIGNED NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_deal_deliveries_deal_trip (deal_id, trip_number),
    KEY idx_deal_deliveries_replaces (replaces_delivery_id),
    CONSTRAINT fk_deal_deliveries_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT
);

CREATE TABLE payments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id_local_id BIGINT UNSIGNED NOT NULL,
    payment_type VARCHAR(50) NULL,
    amount DECIMAL(10, 2) NULL DEFAULT NULL,
    paid_in VARCHAR(50) NULL,
    paid_at TIMESTAMP NULL DEFAULT NULL,
    payment_status VARCHAR(30) NULL DEFAULT NULL,
    currency VARCHAR(10) NULL DEFAULT NULL,
    payrex_checkout_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_payment_intent_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_payment_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_status VARCHAR(30) NULL DEFAULT NULL,
    failure_reason TEXT NULL,
    proof_path VARCHAR(255) NULL DEFAULT NULL,
    proof_name VARCHAR(255) NULL DEFAULT NULL,
    proof_mime VARCHAR(100) NULL DEFAULT NULL,
    proof_uploaded_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_payments_payrex_checkout_id (payrex_checkout_id),
    KEY idx_payments_payrex_payment_intent_id (payrex_payment_intent_id),
    KEY idx_payments_payrex_payment_id (payrex_payment_id),
    CONSTRAINT fk_payments_deal_id FOREIGN KEY (deal_id_local_id) REFERENCES deals(id) ON DELETE RESTRICT
);

/*
 * A buyer may owe part of a deal ("utang"). Each installment is one scheduled
 * slice of that balance with its own deadline and partial-payment progress.
 */
CREATE TABLE deal_installments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    installment_number INT UNSIGNED NOT NULL,
    label VARCHAR(100) NULL DEFAULT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    paid_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
    due_date DATE NULL DEFAULT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    paid_at TIMESTAMP NULL DEFAULT NULL,
    payment_id BIGINT UNSIGNED NULL DEFAULT NULL,
    notes TEXT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_deal_installments_deal_number (deal_id, installment_number),
    CONSTRAINT fk_deal_installments_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT,
    CONSTRAINT fk_deal_installments_payment_id FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL
);

-- ------------------------------------------------------------
-- Refunds and PayRex webhook events
-- ------------------------------------------------------------

CREATE TABLE refunds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id BIGINT UNSIGNED NOT NULL,
    amount DECIMAL(10, 2) NULL DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'requested',
    reason TEXT NULL,
    requested_at TIMESTAMP NULL DEFAULT NULL,
    refunded_at TIMESTAMP NULL DEFAULT NULL,
    refund_note TEXT NULL,
    payrex_refund_id VARCHAR(255) NULL DEFAULT NULL,
    payrex_status VARCHAR(30) NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    UNIQUE KEY uq_refunds_deal_id (deal_id),
    UNIQUE KEY uq_refunds_payrex_refund_id (payrex_refund_id),
    CONSTRAINT fk_refunds_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT
);

CREATE TABLE payrex_events (
    id VARCHAR(255) PRIMARY KEY,
    type VARCHAR(100) NULL DEFAULT NULL,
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
    messages TEXT NOT NULL,
    time_stamp TIMESTAMP NULL DEFAULT NULL,
    seen BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(50) NULL,
    CONSTRAINT fk_chats_from_id FOREIGN KEY (from_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_chats_to_id FOREIGN KEY (to_id) REFERENCES users(id) ON DELETE RESTRICT
);
