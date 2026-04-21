/*
 * ============================================================
 *  HARVESTGUARD AI — ESP32 Sensor Firmware
 *  Sensors: DHT22 (Temp + Humidity) + MQ135 (Air Quality)
 *  Protocol: HTTP POST JSON → Your Backend every 10 seconds
 * ============================================================
 *
 *  WIRING DIAGRAM:
 *  ┌─────────────────────────────────────────────────────┐
 *  │  DHT22 (Temperature + Humidity)                     │
 *  │  Pin 1 (VCC)  → ESP32 3.3V                         │
 *  │  Pin 2 (DATA) → ESP32 GPIO 4  [+ 10kΩ pullup]      │
 *  │  Pin 4 (GND)  → ESP32 GND                          │
 *  │                                                     │
 *  │  MQ135 (Air Quality / Freshness)                    │
 *  │  VCC  → ESP32 5V (VIN pin)                         │
 *  │  GND  → ESP32 GND                                  │
 *  │  AOUT → ESP32 GPIO 34 (ADC1_CH6)                   │
 *  │  DOUT → ESP32 GPIO 35 (optional digital threshold)  │
 *  └─────────────────────────────────────────────────────┘
 *
 *  LIBRARIES TO INSTALL (Arduino IDE → Tools → Manage Libraries):
 *  1. "DHT sensor library" by Adafruit
 *  2. "Adafruit Unified Sensor" by Adafruit
 *  3. "ArduinoJson" by Benoit Blanchon (v6.x)
 *  4. "WiFi" — built-in with ESP32 board package
 *  5. "HTTPClient" — built-in with ESP32 board package
 *
 *  BOARD SETUP:
 *  Tools → Board → ESP32 Arduino → "ESP32 Dev Module"
 *  Tools → Port → (your COM port)
 *  Upload Speed: 115200
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

// ─── CONFIGURATION — EDIT THESE ───────────────────────────
const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Your backend URL — change to your deployed server IP or domain
// For local testing: "http://127.0.0.1:3001/api/sensors" (use your PC IP on same network)
// For production:    "https://yourserver.com/api/sensors"
// On Windows, find your local IP: Open cmd → ipconfig → look for IPv4 Address (usually 192.168.x.x)
const char* BACKEND_URL   = "http://127.0.0.1:3001/api/sensors";  // ← UPDATE THIS TO YOUR LOCAL IP!

// Unique truck/device ID — change for each truck
const char* TRUCK_ID      = "truck-001";  // ← MUST match frontend WebSocket connection
const char* FARMER_ID     = "FARMER-PB2847";

// How often to send data (milliseconds)
const int SEND_INTERVAL_MS = 10000; // 10 seconds
// ──────────────────────────────────────────────────────────

// ─── PIN DEFINITIONS ──────────────────────────────────────
#define DHT_PIN        4      // GPIO4 → DHT22 DATA pin
#define DHT_TYPE       DHT22  // Use DHT11 if that's your sensor
#define MQ135_AOUT_PIN 34     // GPIO34 → MQ135 analog output
#define MQ135_DOUT_PIN 35     // GPIO35 → MQ135 digital threshold
#define LED_STATUS_PIN 2      // Built-in LED (GPIO2 on most ESP32)
// ──────────────────────────────────────────────────────────

// ─── CALIBRATION VALUES ───────────────────────────────────
// MQ135 RAW ADC range is 0–4095 (12-bit ADC on ESP32)
// In fresh clean air: ~200–400 raw
// In polluted air (spoiling cargo): ~800–4095
// Freshness score = inverse mapping of ADC value to 0–100
const int MQ135_CLEAN_AIR  = 300;   // Raw ADC in clean air (calibrate this!)
const int MQ135_SPOILED    = 2500;  // Raw ADC at fully spoiled (calibrate this!)
// ──────────────────────────────────────────────────────────

DHT dht(DHT_PIN, DHT_TYPE);

unsigned long lastSendTime = 0;
int consecutiveFailures = 0;

void setup() {
  Serial.begin(115200);
  delay(500);

  pinMode(LED_STATUS_PIN, OUTPUT);
  pinMode(MQ135_DOUT_PIN, INPUT);

  Serial.println("\n========================================");
  Serial.println("  HARVESTGUARD AI — Sensor Node Boot");
  Serial.println("========================================");

  // Initialize DHT sensor
  dht.begin();
  Serial.println("[DHT22] Initialized on GPIO " + String(DHT_PIN));

  // MQ135 warm-up (IMPORTANT: MQ135 needs ~2 min to stabilize)
  Serial.println("[MQ135] Warming up... (120 seconds for accurate readings)");
  blinkLED(3, 200); // 3 fast blinks = starting warmup

  // Warm up with progress indicator
  for (int i = 0; i <= 120; i += 10) {
    Serial.print("[MQ135] Warmup: ");
    Serial.print(i);
    Serial.println("s / 120s");
    delay(10000);
  }

  Serial.println("[MQ135] Warmup complete!");
  blinkLED(5, 100); // 5 fast blinks = warmup done

  // Connect to WiFi
  connectWiFi();

  Serial.println("\n[SYSTEM] Ready! Sending data every " + String(SEND_INTERVAL_MS/1000) + " seconds.");
}

void loop() {
  // Reconnect WiFi if dropped
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WiFi] Connection lost — reconnecting...");
    connectWiFi();
  }

  unsigned long now = millis();
  if (now - lastSendTime >= SEND_INTERVAL_MS) {
    lastSendTime = now;
    readAndSendData();
  }
}

void readAndSendData() {
  // ── Read DHT22 ──
  float humidity    = dht.readHumidity();
  float temperature = dht.readTemperature(); // Celsius

  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("[DHT22] ERROR: Failed to read! Check wiring.");
    blinkLED(2, 500); // 2 slow blinks = sensor error
    return;
  }

  // ── Read MQ135 ──
  int mq135Raw   = analogRead(MQ135_AOUT_PIN);
  bool mq135Alert = digitalRead(MQ135_DOUT_PIN) == LOW; // LOW = threshold exceeded

  // ── Calculate Freshness Score (0–100) ──
  // Higher ADC = worse air quality = lower freshness
  int freshnessScore = calculateFreshness(mq135Raw, temperature, humidity);

  // ── Calculate PPM estimate (CO2-equivalent) ──
  float ppm = map(mq135Raw, 0, 4095, 400, 5000); // Rough estimate

  // ── Print to Serial Monitor ──
  Serial.println("\n--- Sensor Reading ---");
  Serial.print("[DHT22] Temp: ");     Serial.print(temperature); Serial.println("°C");
  Serial.print("[DHT22] Humidity: "); Serial.print(humidity);    Serial.println("%");
  Serial.print("[MQ135] Raw ADC: ");  Serial.println(mq135Raw);
  Serial.print("[MQ135] Est. PPM: "); Serial.println(ppm);
  Serial.print("[MQ135] Alert: ");    Serial.println(mq135Alert ? "YES ⚠" : "No");
  Serial.print("[CALC]  Freshness: "); Serial.println(freshnessScore);
  Serial.println("----------------------");

  // ── Build JSON payload ──
  StaticJsonDocument<256> doc;
  doc["truck_id"]       = TRUCK_ID;
  doc["farmer_id"]      = FARMER_ID;
  doc["temperature"]    = round(temperature * 10.0) / 10.0; // 1 decimal
  doc["humidity"]       = round(humidity * 10.0) / 10.0;
  doc["mq135_raw"]      = mq135Raw;
  doc["mq135_ppm"]      = (int)ppm;
  doc["mq135_alert"]    = mq135Alert;
  doc["freshness"]      = freshnessScore;
  doc["timestamp"]      = millis(); // Backend replaces with real timestamp

  String jsonPayload;
  serializeJson(doc, jsonPayload);

  Serial.println("[HTTP] Sending: " + jsonPayload);

  // ── Send HTTP POST ──
  sendToBackend(jsonPayload);
}

int calculateFreshness(int rawADC, float temp, float humidity) {
  /*
   * Freshness score algorithm:
   * - Base: inversely proportional to MQ135 ADC
   * - Penalty: high temperature accelerates spoilage
   * - Penalty: very low OR very high humidity is bad
   *
   * Score: 0 (fully spoiled) → 100 (perfectly fresh)
   */

  // Base air quality score from MQ135
  int airScore = map(
    constrain(rawADC, MQ135_CLEAN_AIR, MQ135_SPOILED),
    MQ135_CLEAN_AIR, MQ135_SPOILED,
    100, 0
  );

  // Temperature penalty
  // Ideal cold chain: 2–6°C for leafy veg
  // Above 8°C: each degree = -3 points
  float tempPenalty = 0;
  if (temp > 8.0) {
    tempPenalty = (temp - 8.0) * 3.0;
  } else if (temp > 6.0) {
    tempPenalty = (temp - 6.0) * 1.5;
  }

  // Humidity penalty
  // Ideal: 65–85% RH
  float humPenalty = 0;
  if (humidity < 50.0) {
    humPenalty = (50.0 - humidity) * 0.5;
  } else if (humidity > 90.0) {
    humPenalty = (humidity - 90.0) * 0.3;
  }

  int freshness = (int)(airScore - tempPenalty - humPenalty);
  return constrain(freshness, 0, 100);
}

void sendToBackend(String payload) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[HTTP] ERROR: WiFi not connected, skipping send.");
    consecutiveFailures++;
    return;
  }

  HTTPClient http;
  http.begin(BACKEND_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Secret", "mysecret123");  // Must match .env DEVICE_SECRET
  http.setTimeout(8000); // 8 second timeout

  int httpCode = http.POST(payload);

  if (httpCode == 200 || httpCode == 201) {
    String response = http.getString();
    Serial.println("[HTTP] ✓ Success (" + String(httpCode) + "): " + response);
    consecutiveFailures = 0;
    blinkLED(1, 100); // 1 quick blink = success

    // Parse response to check if alert was triggered
    StaticJsonDocument<200> respDoc;
    DeserializationError err = deserializeJson(respDoc, response);
    if (!err && respDoc["alert_triggered"].as<bool>()) {
      Serial.println("[ALERT] ⚠ Backend triggered spoilage alert!");
      blinkLED(10, 80); // Rapid blinks = alert!
    }
  } else {
    Serial.println("[HTTP] ✗ Failed. HTTP code: " + String(httpCode));
    consecutiveFailures++;

    if (consecutiveFailures >= 5) {
      Serial.println("[SYSTEM] 5 consecutive failures — restarting WiFi...");
      WiFi.disconnect();
      delay(2000);
      connectWiFi();
      consecutiveFailures = 0;
    }
  }

  http.end();
}

void connectWiFi() {
  Serial.print("[WiFi] Connecting to: ");
  Serial.println(WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(1000);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] ✓ Connected!");
    Serial.print("[WiFi] IP Address: ");
    Serial.println(WiFi.localIP());
    Serial.print("[WiFi] Signal: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");
    blinkLED(3, 300);
  } else {
    Serial.println("\n[WiFi] ✗ FAILED. Check credentials.");
    Serial.println("[WiFi] Retrying in 30 seconds...");
    delay(30000);
    ESP.restart(); // Restart and try again
  }
}

void blinkLED(int times, int delayMs) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_STATUS_PIN, HIGH);
    delay(delayMs);
    digitalWrite(LED_STATUS_PIN, LOW);
    delay(delayMs);
  }
}
