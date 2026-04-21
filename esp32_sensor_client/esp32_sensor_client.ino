#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

const char* serverUrl = "http://YOUR_SERVER_IP:3001/api/sensors";
const char* deviceSecret = "YOUR_DEVICE_SECRET_FROM_ENV";

#define DHTPIN 4
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

const char* truckId = "TRUCK-042";
const char* farmerId = "FARMER-001";

void setup() {
  Serial.begin(115200);
  dht.begin();
  
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    Serial.println("Connecting to WiFi...");
  }
  Serial.println("WiFi connected");
  Serial.println(WiFi.localIP());
}

void loop() {
  static unsigned long lastSend = 0;
  if (millis() - lastSend > 10000) {  // Send every 10 seconds
    sendSensorData();
    lastSend = millis();
  }
}

void sendSensorData() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi not connected");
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

  String jsonPayload = "{";
  jsonPayload += "\"truck_id\":\"" + String(truckId) + "\",";
  jsonPayload += "\"farmer_id\":\"" + String(farmerId) + "\",";
  jsonPayload += "\"temperature\":" + String(temperature, 2) + ",";
  jsonPayload += "\"humidity\":" + String(humidity, 2) + ",";
  jsonPayload += "\"freshness\":" + String(freshness);
  jsonPayload += "}";

  Serial.println("Sending: " + jsonPayload);
  
  int httpResponseCode = http.POST(jsonPayload);
  
  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.println("Response: " + response);
  } else {
    Serial.println("Error: " + String(httpResponseCode));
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