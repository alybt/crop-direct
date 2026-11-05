CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    first_name VARCHAR(100) NOT NULL,
    middle_name VARCHAR(100),
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) CHECK (role IN ('admin', 'manager', 'buyer')),
    verification VARCHAR(50),
    deleted_at TIMESTAMP NULL DEFAULT NULL -- Added for Soft Deletes
);

CREATE TABLE documents (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    status VARCHAR(50),
    verified_at TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) -- CASCADE removed; deletion is restricted if documents exist
);

CREATE TABLE crops (
    id INT PRIMARY KEY AUTO_INCREMENT,
    crop_name VARCHAR(100) NOT NULL
);

CREATE TABLE workers (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(150) NOT NULL,
    salary DECIMAL(10, 2)
);

CREATE TABLE cycles (
    id INT PRIMARY KEY AUTO_INCREMENT,
    crop_id INT NOT NULL,
    farmer_id INT NOT NULL,
    tree_count INT NULL DEFAULT NULL,
    total_puhunan DECIMAL(12, 2) DEFAULT 0.00,
    status VARCHAR(50),
    target_profit DECIMAL(12, 2) DEFAULT 0.00,
    date_from DATE,
    date_to DATE,
    deleted_at TIMESTAMP NULL DEFAULT NULL, -- Added for Soft Deletes
    FOREIGN KEY (crop_id) REFERENCES crops(id),
    FOREIGN KEY (farmer_id) REFERENCES users(id)
);

CREATE TABLE cycle_calculators (
    id INT PRIMARY KEY AUTO_INCREMENT,
    cycle_id INT NOT NULL,
    desired_profit DECIMAL(12, 2) DEFAULT 0.00,            
    expected_yield_kg DECIMAL(10, 2),                  
    target_selling_price_per_kg DECIMAL(10, 2),        
    projected_roi_percentage DECIMAL(5, 2),            
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cycle_id) REFERENCES cycles(id) -- CASCADE removed
);

CREATE TABLE expenses (
    id INT PRIMARY KEY AUTO_INCREMENT,
    cycle_id INT NOT NULL,
    category VARCHAR(100),
    worker_id INT,
    amount DECIMAL(10, 2) NOT NULL,
    expense_date DATE,
    input_date TIMESTAMP,
    FOREIGN KEY (cycle_id) REFERENCES cycles(id),
    FOREIGN KEY (worker_id) REFERENCES workers(id)
);

CREATE TABLE results (
    id INT PRIMARY KEY AUTO_INCREMENT,
    cycle_id INT NOT NULL,
    total_revenue DECIMAL(12, 2),
    total_transport_cost DECIMAL(10, 2),
    final_net_profit DECIMAL(12, 2),
    FOREIGN KEY (cycle_id) REFERENCES cycles(id)
);

CREATE TABLE stocks (
    id INT PRIMARY KEY AUTO_INCREMENT,
    cycle_id INT NOT NULL,
    quantity_harvested_kg DECIMAL(10, 2),
    quantity_remaining_kg DECIMAL(10, 2),
    quality_grade VARCHAR(50),
    FOREIGN KEY (cycle_id) REFERENCES cycles(id)
);

CREATE TABLE local_buys (
    id INT PRIMARY KEY AUTO_INCREMENT,
    stock_id INT NOT NULL,
    quantity DECIMAL(10, 2),
    price_per_kg DECIMAL(10, 2),
    FOREIGN KEY (stock_id) REFERENCES stocks(id)
);

CREATE TABLE listings (
    id INT PRIMARY KEY AUTO_INCREMENT,
    stock_id INT NOT NULL,
    quantity_kg DECIMAL(10, 2),
    asking_price_per_kg DECIMAL(10, 2),
    is_transportation_avail BOOLEAN,
    status VARCHAR(50),
    FOREIGN KEY (stock_id) REFERENCES stocks(id)
);

CREATE TABLE offers (
    id INT PRIMARY KEY AUTO_INCREMENT,
    buyer_id INT NOT NULL,
    listing_id INT NOT NULL,
    offered_price_per_kg DECIMAL(10, 2),
    valid_until TIMESTAMP,
    password VARCHAR(255),
    role VARCHAR(50) CHECK (role IN ('admin', 'manager', 'buyer')),
    status VARCHAR(50),
    verification VARCHAR(50),
    FOREIGN KEY (buyer_id) REFERENCES users(id),
    FOREIGN KEY (listing_id) REFERENCES listings(id)
);

CREATE TABLE deals (
    id INT PRIMARY KEY AUTO_INCREMENT,
    offer_id INT NOT NULL,
    agreed_price_per_kg DECIMAL(10, 2),
    agree_price_per_kg DECIMAL(10, 2),
    delivery_date DATE,
    status VARCHAR(50),
    FOREIGN KEY (offer_id) REFERENCES offers(id)
);

CREATE TABLE adjustments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    deal_id INT NOT NULL,
    original_price DECIMAL(10, 2),
    revised_price DECIMAL(10, 2),
    reason TEXT,
    FOREIGN KEY (deal_id) REFERENCES deals(id)
);

CREATE TABLE deal_inspections (
    id INT PRIMARY KEY AUTO_INCREMENT,
    deal_id INT NOT NULL,
    arrival_date DATE,
    inspection_status VARCHAR(50),
    accepted BOOLEAN,
    status VARCHAR(50),
    FOREIGN KEY (deal_id) REFERENCES deals(id)
);

CREATE TABLE payments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    deal_id_local_id INT NOT NULL,
    payment_type VARCHAR(50),
    amount DECIMAL(10, 2),
    paid_in VARCHAR(50),
    paid_at TIMESTAMP
);

CREATE TABLE chats (
    id INT PRIMARY KEY AUTO_INCREMENT,
    from_id INT NOT NULL,
    to_id INT NOT NULL,
    messages TEXT,
    time_stamp TIMESTAMP,
    seen BOOLEAN,
    status VARCHAR(50),
    FOREIGN KEY (from_id) REFERENCES users(id),
    FOREIGN KEY (to_id) REFERENCES users(id)
);