#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

// ============ CONFIGURATION ============
const char* ssid = "Harsh iphone";
const char* password = "heer2005";

const char* serverUrl = "http://192.168.1.105:3001/api/sensors";
const char* deviceSecret = "2bb11876bd99e9c2914e5f9e163c85485167a72612f92db35da9e2aef109bece";

#define DHTPIN 4
#define DHTTYPE DHT22

const char* truckId = "TRUCK-042";
const char* farmerId = "FARMER-001";
// ======================================

DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(115200);
  dht.begin();
  
  Serial.println("Connecting to WiFi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    Serial.print(".");
  }
  Serial.println("\nWiFi connected!");
  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  static unsigned long lastSend = 0;
  if (millis() - lastSend > 10000) {
    sendSensorData();
    lastSend = millis();
  }
}

void sendSensorData() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected!");
    return;
  }

  HTTPClient http;
  http.begin(serverUrl);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-secret", deviceSecret);

  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  if (isnan(temperature)) temperature = 0;
  if (isnan(humidity)) humidity = 0;

  int freshness = calculateFreshness(temperature, humidity);

  String jsonPayload = "{\"truck_id\":\"" + String(truckId) + "\",";
  jsonPayload += "\"farmer_id\":\"" + String(farmerId) + "\",";
  jsonPayload += "\"temperature\":" + String(temperature, 2) + ",";
  jsonPayload += "\"humidity\":" + String(humidity, 2) + ",";
  jsonPayload += "\"freshness\":" + String(freshness) + "}";

  Serial.println("Sending: " + jsonPayload);
  
  int code = http.POST(jsonPayload);
  
  if (code > 0) {
    Serial.println("Response code: " + String(code));
    Serial.println("Response: " + http.getString());
  } else {
    Serial.println("Error: " + String(code));
  }
  
  http.end();
}

int calculateFreshness(float temp, float humidity) {
  int freshness = 100;
  
  if (temp > 12) freshness -= 30;
  else if (temp > 8) freshness -= 15;
  
  if (humidity < 50) freshness -= 20;
  else if (humidity < 65) freshness -= 10;
  
  return max(0, min(100, freshness));
}