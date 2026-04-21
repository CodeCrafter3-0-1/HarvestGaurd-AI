# HarvestGuard AI — Complete Hardware + Backend Setup Guide

## What You're Building

```
ESP32 → (WiFi / HTTP POST) → Node.js Backend → PostgreSQL
                                    ↓ (threshold breached)
                               Grok AI (auto-negotiate)
                                    ↓ (WebSocket)
                          Your Website (farmer accepts deal)
```

---

## PART 1: Hardware & Wiring

### Components Needed

| Component | Cost (approx) | Buy From |
|---|---|---|
| ESP32 Dev Board (38-pin) | ₹350–500 | Robu.in / Amazon |
| DHT22 Sensor | ₹150–200 | Robu.in / Amazon |
| MQ135 Gas Sensor Module | ₹120–180 | Robu.in / Amazon |
| 10kΩ resistor (for DHT22) | ₹2 | Any electronics shop |
| Breadboard + jumper wires | ₹100 | Amazon |
| USB cable (Micro-USB) | Already have | — |

**Total: ~₹800–1100**

---

### Wiring Diagram

```
                    ESP32 Dev Board
                ┌─────────────────────┐
                │  3.3V ●─────────────┼──── DHT22 Pin 1 (VCC)
                │  GND  ●─────────────┼──── DHT22 Pin 4 (GND)
                │  GPIO4 ●────[10kΩ]──┼──── DHT22 Pin 2 (DATA)
                │                     │       │
                │                     │     (10kΩ also connects DATA to 3.3V)
                │                     │
                │  VIN (5V) ●─────────┼──── MQ135 VCC
                │  GND  ●─────────────┼──── MQ135 GND
                │  GPIO34 ●───────────┼──── MQ135 AOUT (analog)
                │  GPIO35 ●───────────┼──── MQ135 DOUT (digital, optional)
                └─────────────────────┘
```

### DHT22 Pin Layout (facing the mesh side)
```
┌─────────┐
│ ▓▓▓▓▓▓▓ │  ← mesh/holes side facing you
│         │
└─┬─┬─┬─┬─┘
  1 2 3 4
  │ │   │
  │ │   └─ GND (Pin 4)
  │ └───── DATA (Pin 2) → GPIO4 + 10kΩ pullup to 3.3V
  └─────── VCC (Pin 1) → 3.3V
  (Pin 3 = not connected)
```

### MQ135 Module (has 4 pins)
```
VCC  → ESP32 VIN (5V, NOT 3.3V — needs 5V to heat the sensor)
GND  → ESP32 GND
AOUT → ESP32 GPIO34  ← This gives you the freshness reading
DOUT → ESP32 GPIO35  ← Optional: HIGH/LOW threshold pin
```

> **IMPORTANT:** MQ135 uses 5V on its heater coil. Use the VIN pin on ESP32
> (which outputs 5V from USB). Do NOT use 3.3V — the sensor won't work.

---

## PART 2: Arduino IDE Setup

### Step 1 — Install Arduino IDE
Download from: https://www.arduino.cc/en/software (version 2.x recommended)

### Step 2 — Add ESP32 Board Support
1. Open Arduino IDE
2. Go to **File → Preferences**
3. In "Additional boards manager URLs" paste:
   ```
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
4. Go to **Tools → Board → Boards Manager**
5. Search "esp32" → Install **"esp32 by Espressif Systems"** (version 2.x)

### Step 3 — Install Libraries
Go to **Tools → Manage Libraries** and install:
- `DHT sensor library` by **Adafruit** → Install
- `Adafruit Unified Sensor` by **Adafruit** → Install (dependency)
- `ArduinoJson` by **Benoit Blanchon** → Install v6.x

### Step 4 — Configure the Sketch
Open `harvestguard_sensor.ino` and edit these lines:
```cpp
const char* WIFI_SSID     = "YOUR_WIFI_NAME";      // ← Your WiFi
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";   // ← Your WiFi password
const char* BACKEND_URL   = "http://192.168.1.100:3001/api/sensors"; // ← Your PC IP
const char* TRUCK_ID      = "TRUCK-042";            // ← Unique per truck
```

**To find your PC's IP address:**
- Windows: Open CMD → type `ipconfig` → look for "IPv4 Address"
- Mac/Linux: Open Terminal → type `ifconfig` or `ip a`

### Step 5 — Upload
1. Connect ESP32 via USB
2. **Tools → Board → ESP32 Arduino → "ESP32 Dev Module"**
3. **Tools → Port → COM3** (or whatever port appears)
4. Click **Upload (→)** button
5. When you see "Connecting...", **hold the BOOT button** on ESP32 until upload starts
6. Open **Serial Monitor** (Tools → Serial Monitor) at **115200 baud**

### Step 6 — MQ135 Calibration (Important!)
After flashing, let the sensor warm up for **2 minutes** in clean air.
In Serial Monitor, note the `mq135_raw` value in clean air.
Update these lines in the sketch:
```cpp
const int MQ135_CLEAN_AIR  = 300;   // ← Replace with your clean air reading
const int MQ135_SPOILED    = 2500;  // ← Test near something spoiled/smoky
```

---

## PART 3: Backend Setup

### Prerequisites
- Node.js 18+ → https://nodejs.org
- PostgreSQL 14+ → https://postgresql.org/download

### Step 1 — PostgreSQL Setup
```bash
# Install PostgreSQL (Ubuntu/Debian)
sudo apt install postgresql postgresql-contrib

# Start service
sudo systemctl start postgresql

# Create database
sudo -u postgres psql
CREATE DATABASE harvestguard;
CREATE USER harvestuser WITH PASSWORD 'yourpassword';
GRANT ALL PRIVILEGES ON DATABASE harvestguard TO harvestuser;
\q
```

### Step 2 — Backend Setup
```bash
mkdir harvestguard-backend
cd harvestguard-backend

# Copy server.js here, then:
npm init -y
npm install express pg ws dotenv node-fetch cors

# Create .env file
cp .env.example .env
nano .env   # Fill in your values
```

### Step 3 — Get Grok API Key
1. Go to https://console.x.ai
2. Sign up / log in
3. Create API key → copy it
4. Paste into `.env` as `GROK_API_KEY=xai-...`

### Step 4 — Run Backend
```bash
node server.js
```

You should see:
```
[DB] Connected to PostgreSQL ✓
[DB] Tables ready ✓
========================================
  HARVESTGUARD Backend running!
  HTTP: http://localhost:3001
  WS:   ws://localhost:3001/ws/{truck-id}
========================================
```

### Step 5 — Test It
```bash
# Test health
curl http://localhost:3001/health

# Simulate a sensor reading (test alert trigger)
curl -X POST http://localhost:3001/api/sensors \
  -H "Content-Type: application/json" \
  -H "X-Device-Secret: your_device_secret" \
  -d '{"truck_id":"TRUCK-042","farmer_id":"FARMER-PB2847","temperature":14.5,"humidity":45,"mq135_raw":1800,"mq135_ppm":2200,"freshness":42,"mq135_alert":true}'
```

---

## PART 4: Sensor Data Flow

```
ESP32 reads DHT22 every 10s
         ↓
Calculates freshness score (0-100)
         ↓
HTTP POST → /api/sensors
         ↓
Backend saves to PostgreSQL
         ↓
WebSocket broadcasts to frontend
         ↓
Backend checks: temp > 8°C OR freshness < 60?
         ↓ (YES, 3+ consecutive times)
Saves alert to DB
         ↓
Calls Grok API (auto-negotiation)
         ↓
Grok returns buyers + dialogue
         ↓
WebSocket broadcasts negotiation to YOUR WEBSITE
         ↓
Farmer sees it live → clicks Accept
         ↓
POST /api/deals/confirm → saved to DB
```

---

## PART 5: Connecting Your Website (Farmer Portal)

In your website, connect to WebSocket like this:

```javascript
const ws = new WebSocket('ws://your-backend-ip:3001/ws/TRUCK-042');

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);

  if (msg.type === 'sensor_update') {
    // Update live sensor display
    updateSensors(msg.data);
  }

  if (msg.type === 'alert') {
    // Show spoilage alert banner
    showAlert(msg);
  }

  if (msg.type === 'negotiation_result') {
    // Show buyers + negotiation chat
    showNegotiation(msg.buyers, msg.fallback_vendors);
  }

  if (msg.type === 'deal_confirmed') {
    // Show success screen
    showDealConfirmed(msg);
  }
};
```

---

## Troubleshooting

| Problem | Solution |
|---|---|
| DHT22 reads `nan` | Check 10kΩ pullup resistor between DATA and 3.3V |
| MQ135 always high | Let it warm up 2 mins; check if connected to 5V (VIN), not 3.3V |
| ESP32 won't upload | Hold BOOT button while uploading; try lower baud rate |
| Backend can't connect to DB | Check DB_PASS in .env; try `psql -U postgres` manually |
| Grok API returns 401 | Check GROK_API_KEY in .env; make sure no spaces |
| WebSocket not connecting | Check firewall; make sure using `ws://` not `wss://` for local |
