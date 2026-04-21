/* 
 * ============================================================
 *  HARVESTGUARD AI — Scientific Database Initialization
 *  Target: PostgreSQL / TimeScaleDB
 *  Project: Post-Harvest Loss Prevention Suite v2.0
 * ============================================================
 */

-- 1. MASTER PRODUCE DATA (Threshold-driven Intelligence)
CREATE TABLE IF NOT EXISTS produce_master (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(100) UNIQUE NOT NULL,
    min_safe_temp       NUMERIC(5,2),         -- °C
    max_safe_temp       NUMERIC(5,2),         -- °C
    spoilage_trigger    NUMERIC(5,2),         -- Critical threshold (>°C)
    min_humidity        NUMERIC(5,2),         -- %
    max_humidity        NUMERIC(5,2),         -- %
    respiration_class   VARCHAR(50),          -- 'Extremely High' to 'Low'
    is_tropical         BOOLEAN DEFAULT FALSE, -- Handles chilling injury logic
    base_market_price   NUMERIC(10,2)         -- ₹/kg
);

-- 2. TRUCK TELEMETRY (Real-time IoT Data Flow)
CREATE TABLE IF NOT EXISTS sensor_readings (
    id                  BIGSERIAL PRIMARY KEY,
    truck_id            VARCHAR(50) NOT NULL,
    produce_id          INTEGER REFERENCES produce_master(id),
    temperature         NUMERIC(5,2),
    humidity            NUMERIC(5,2),
    ethylene_ppm        NUMERIC(10,2),        -- Spoilage Gas Detection
    co2_ppm             INTEGER,
    freshness_index     INTEGER DEFAULT 100,  -- Calculated by AI Backend
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- 3. AI ALERTS & INCIDENTS
CREATE TABLE IF NOT EXISTS alerts (
    id                  SERIAL PRIMARY KEY,
    truck_id            VARCHAR(50) NOT NULL,
    alert_type          VARCHAR(100),         -- 'Temp spike', 'Gas Surge'
    severity            VARCHAR(20),          -- 'Warning', 'Critical'
    trigger_value       NUMERIC(10,2),
    resolved            BOOLEAN DEFAULT FALSE,
    ai_recommendation   TEXT,                 -- AI suggested reroute/ventilation
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- 4. SMART REROUTE DEALS (AI Negotiator History)
CREATE TABLE IF NOT EXISTS deals (
    id                  SERIAL PRIMARY KEY,
    truck_id            VARCHAR(50),
    buyer_name          VARCHAR(255),
    agreed_price        NUMERIC(10,2),
    market_loss_avoided NUMERIC(15,2),        -- AI profit recovery metric
    deal_status         VARCHAR(50),          -- 'Confirmed', 'Rejected'
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- SEEDING MASTER SCIENTIFIC DATA
INSERT INTO produce_master (name, min_safe_temp, max_safe_temp, spoilage_trigger, min_humidity, max_humidity, respiration_class, is_tropical, base_market_price) VALUES
('Tomato (Ripe)', 13, 18, 20, 90, 95, 'Moderate', false, 35.00),
('Banana', 13, 14, 20, 90, 95, 'High', true, 80.00),
('Spinach', 0, 2, 5, 95, 100, 'Extremely High', false, 60.00),
('Mango', 13, 15, 18, 85, 90, 'High', true, 250.00),
('Potato', 4, 10, 15, 90, 95, 'Low', false, 25.00),
('Onion', 0, 5, 10, 65, 70, 'Low', false, 30.00),
('Mushroom', 0, 2, 5, 95, 95, 'Extremely High', false, 220.00),
('Apple', 0, 4, 4, 90, 95, 'Low', false, 120.00);

-- CREATE INDEXES FOR PERFORMANCE
CREATE INDEX idx_telemetry_truck ON sensor_readings(truck_id, created_at DESC);
CREATE INDEX idx_alerts_active ON alerts(resolved) WHERE resolved = false;

/* End of DB Initialization */
