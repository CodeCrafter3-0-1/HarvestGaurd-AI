// ESP32 WebSocket Server Example (Arduino IDE)
// This code runs on your ESP32 to send sensor data to the web app

#include <WiFi.h>
#include <WebSocketsServer.h>
#include <DHT.h>

// WiFi credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// WebSocket server on port 8080
WebSocketsServer webSocket(8080);

// DHT sensor
#define DHTPIN 4
#define DHTTYPE DHT11
DHT dht(DHTPIN, DHTTYPE);

// Additional sensors (example pins)
#define TEMP_SENSOR_PIN 34  // Analog pin for temperature sensor
#define HUMIDITY_SENSOR_PIN 35  // Analog pin for humidity sensor
#define ETHYLENE_SENSOR_PIN 32  // Analog pin for ethylene sensor
#define CO2_SENSOR_PIN 33  // Analog pin for CO2 sensor

// Produce configuration
struct ProduceConfig {
  String name;
  float maxTemp;
  float minTemp;
  float maxHumidity;
  float minHumidity;
  float maxEthylenePPM;
  float maxCO2PPM;
  float sellingPrice;
};

ProduceConfig currentConfig = {"", 25.0, 0.0, 100.0, 0.0, 4.5, 2000.0, 0.0};

void setup() {
  Serial.begin(115200);
  dht.begin();

  // Connect to WiFi
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    Serial.println("Connecting to WiFi...");
  }
  Serial.println("Connected to WiFi");
  Serial.println(WiFi.localIP());

  // Start WebSocket server
  webSocket.begin();
  webSocket.onEvent(webSocketEvent);
  Serial.println("WebSocket server started on port 8080");
}

void loop() {
  webSocket.loop();

  // Send sensor data every 2 seconds
  static unsigned long lastSend = 0;
  if (millis() - lastSend > 2000) {
    sendSensorData();
    lastSend = millis();
  }
}

void sendSensorData() {
  // Read sensors
  float dhtTemp = dht.readTemperature();
  float dhtHumidity = dht.readHumidity();

  // Read gas sensors (placeholder - you'll need calibration)
  int ethyleneRaw = analogRead(ETHYLENE_SENSOR_PIN);
  int co2Raw = analogRead(CO2_SENSOR_PIN);
  
  // Convert to actual values (calibration needed)
  float ethylenePPM = map(ethyleneRaw, 0, 4095, 0, 10); // Example mapping
  float co2PPM = map(co2Raw, 0, 4095, 400, 5000); // Example mapping

  // If DHT fails, use alternative sensors
  if (isnan(dhtTemp) || isnan(dhtHumidity)) {
    // Read analog sensors (you'll need to calibrate these)
    int tempRaw = analogRead(TEMP_SENSOR_PIN);
    int humRaw = analogRead(HUMIDITY_SENSOR_PIN);

    // Convert to actual values (calibration needed)
    dhtTemp = map(tempRaw, 0, 4095, -10, 50);  // Example mapping
    dhtHumidity = map(humRaw, 0, 4095, 0, 100); // Example mapping
  }

  // Check for spoilage alerts based on current config
  bool tempAlert = (dhtTemp > currentConfig.maxTemp || dhtTemp < currentConfig.minTemp);
  bool humidityAlert = (dhtHumidity > currentConfig.maxHumidity || dhtHumidity < currentConfig.minHumidity);
  bool gasAlert = (ethylenePPM > currentConfig.maxEthylenePPM || co2PPM > currentConfig.maxCO2PPM);

  // Create JSON payload
  String jsonData = "{";
  jsonData += "\"sensors\":{";
  jsonData += "\"temp\":" + String(dhtTemp, 1) + ",";
  jsonData += "\"humidity\":" + String(dhtHumidity, 1) + ",";
  jsonData += "\"ethylene_ppm\":" + String(ethylenePPM, 1) + ",";
  jsonData += "\"co2_ppm\":" + String(co2PPM, 1);
  jsonData += "},";
  jsonData += "\"alerts\":{";
  jsonData += "\"temp\":" + String(tempAlert ? "true" : "false") + ",";
  jsonData += "\"humidity\":" + String(humidityAlert ? "true" : "false") + ",";
  jsonData += "\"gas\":" + String(gasAlert ? "true" : "false");
  jsonData += "},";
  jsonData += "\"produce\":\"" + currentConfig.name + "\",";
  jsonData += "\"selling_price\":" + String(currentConfig.sellingPrice, 2);
  jsonData += "}";

  // Send to all connected clients
  webSocket.broadcastTXT(jsonData);
  Serial.println("Sent: " + jsonData);
}

void webSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length) {
  switch(type) {
    case WStype_DISCONNECTED:
      Serial.printf("[%u] Disconnected!\n", num);
      break;
    case WStype_CONNECTED:
      {
        IPAddress ip = webSocket.remoteIP(num);
        Serial.printf("[%u] Connected from %d.%d.%d.%d\n", num, ip[0], ip[1], ip[2], ip[3]);
      }
      break;
    case WStype_TEXT:
      {
        Serial.printf("[%u] Text: %s\n", num, payload);
        
        // Parse config message
        String message = String((char*)payload);
        if (message.indexOf("\"type\":\"config\"") >= 0) {
          // Parse JSON config
          // Simple parsing - in production use ArduinoJson library
          int produceStart = message.indexOf("\"produce\":\"") + 11;
          int produceEnd = message.indexOf("\"", produceStart);
          currentConfig.name = message.substring(produceStart, produceEnd);
          
          // Parse thresholds
          int maxTempStart = message.indexOf("\"maxTemp\":") + 9;
          int maxTempEnd = message.indexOf(",", maxTempStart);
          currentConfig.maxTemp = message.substring(maxTempStart, maxTempEnd).toFloat();
          
          int minTempStart = message.indexOf("\"minTemp\":") + 9;
          int minTempEnd = message.indexOf(",", minTempStart);
          currentConfig.minTemp = message.substring(minTempStart, minTempEnd).toFloat();
          
          int maxHumStart = message.indexOf("\"maxHumidity\":") + 13;
          int maxHumEnd = message.indexOf(",", maxHumStart);
          currentConfig.maxHumidity = message.substring(maxHumStart, maxHumEnd).toFloat();
          
          int minHumStart = message.indexOf("\"minHumidity\":") + 13;
          int minHumEnd = message.indexOf(",", minHumStart);
          currentConfig.minHumidity = message.substring(minHumStart, minHumEnd).toFloat();
          
          int maxEthStart = message.indexOf("\"maxEthylene\":") + 13;
          int maxEthEnd = message.indexOf(",", maxEthStart);
          currentConfig.maxEthylenePPM = message.substring(maxEthStart, maxEthEnd).toFloat();
          
          int maxCO2Start = message.indexOf("\"maxCO2\":") + 8;
          int maxCO2End = message.indexOf(",", maxCO2Start);
          currentConfig.maxCO2PPM = message.substring(maxCO2Start, maxCO2End).toFloat();
          
          int priceStart = message.indexOf("\"sellingPrice\":") + 14;
          int priceEnd = message.indexOf("}", priceStart);
          currentConfig.sellingPrice = message.substring(priceStart, priceEnd).toFloat();
          
          Serial.println("Updated config for: " + currentConfig.name);
        }
      }
      break;
  }
}