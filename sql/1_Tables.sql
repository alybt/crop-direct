-- ============================================================
-- CropDirect — Raw reference schema (MySQL / MariaDB dialect)
-- Mirrors backend/database/migrations (updated 2026-11-17).
--
-- Laravel's $table->id() / foreignId() create BIGINT UNSIGNED
-- columns, so primary and foreign keys use that type here.
-- The application itself manages these tables through
-- `php artisan migrate`; this file is for reference only.
-- ============================================================

-- ------------------------------------------------------------
-- Users, authentication and OAuth/Sanctum
-- ------------------------------------------------------------

CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    middle_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NULL,
    verification VARCHAR(50) NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL -- Soft deletes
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

CREATE TABLE crops (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    crop_name VARCHAR(100) NOT NULL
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
    date_from DATE NULL,
    date_to DATE NULL,
    deleted_at TIMESTAMP NULL DEFAULT NULL, -- Soft deletes
    CONSTRAINT fk_cycles_crop_id FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE RESTRICT,
    CONSTRAINT fk_cycles_farmer_id FOREIGN KEY (farmer_id) REFERENCES users(id) ON DELETE RESTRICT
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
-- Expenses and results
-- ------------------------------------------------------------

CREATE TABLE expenses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    category VARCHAR(100) NULL,
    worker_id BIGINT UNSIGNED NULL,
    amount DECIMAL(10, 2) NOT NULL,
    expense_date DATE NULL,
    input_date TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_expenses_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT,
    CONSTRAINT fk_expenses_worker_id FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE SET NULL
);

CREATE TABLE results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cycle_id BIGINT UNSIGNED NOT NULL,
    total_revenue DECIMAL(12, 2) NULL DEFAULT NULL,
    total_transport_cost DECIMAL(10, 2) NULL DEFAULT NULL,
    final_net_profit DECIMAL(12, 2) NULL DEFAULT NULL,
    CONSTRAINT fk_results_cycle_id FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE RESTRICT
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
-- Deals, inspections, adjustments and payments
-- ------------------------------------------------------------

CREATE TABLE deals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    offer_id BIGINT UNSIGNED NOT NULL,
    agreed_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL,
    agree_price_per_kg DECIMAL(10, 2) NULL DEFAULT NULL, -- Legacy duplicate column, kept for compatibility
    delivery_date DATE NULL,
    status VARCHAR(50) NULL,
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
    CONSTRAINT fk_deal_inspections_deal_id FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT
);

CREATE TABLE payments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deal_id_local_id BIGINT UNSIGNED NOT NULL, -- No FK in the current migration
    payment_type VARCHAR(50) NULL,
    amount DECIMAL(10, 2) NULL DEFAULT NULL,
    paid_in VARCHAR(50) NULL,
    paid_at TIMESTAMP NULL DEFAULT NULL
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

-- ------------------------------------------------------------
-- Laravel framework tables (cache, queue, failed jobs)
-- ------------------------------------------------------------

CREATE TABLE cache (
    `key` VARCHAR(255) PRIMARY KEY,
    value MEDIUMTEXT NOT NULL,
    expiration BIGINT NOT NULL,
    KEY cache_expiration_index (expiration)
);

CREATE TABLE cache_locks (
    `key` VARCHAR(255) PRIMARY KEY,
    owner VARCHAR(255) NOT NULL,
    expiration BIGINT NOT NULL,
    KEY cache_locks_expiration_index (expiration)
);

CREATE TABLE jobs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    queue VARCHAR(255) NOT NULL,
    payload LONGTEXT NOT NULL,
    attempts SMALLINT UNSIGNED NOT NULL,
    reserved_at INT UNSIGNED NULL,
    available_at INT UNSIGNED NOT NULL,
    created_at INT UNSIGNED NOT NULL,
    KEY jobs_queue_index (queue)
);

CREATE TABLE job_batches (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    total_jobs INT NOT NULL,
    pending_jobs INT NOT NULL,
    failed_jobs INT NOT NULL,
    failed_job_ids LONGTEXT NOT NULL,
    options MEDIUMTEXT NULL,
    cancelled_at INT NULL,
    created_at INT NOT NULL,
    finished_at INT NULL
);

CREATE TABLE failed_jobs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid VARCHAR(255) NOT NULL UNIQUE,
    connection VARCHAR(255) NOT NULL,
    queue VARCHAR(255) NOT NULL,
    payload LONGTEXT NOT NULL,
    exception LONGTEXT NOT NULL,
    failed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY failed_jobs_connection_queue_failed_at_index (connection, queue, failed_at)
);
