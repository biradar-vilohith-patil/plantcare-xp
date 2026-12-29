/*
 * PlantCare XP - ESP32-C3 sensor node
 * ---------------------------------------------------------------
 * Reads a capacitive soil moisture probe, a BME280 (temperature and
 * humidity) and a BH1750 (lux), then POSTs one JSON payload to the
 * PlantCare XP FastAPI backend:
 *
 *     POST {API_URL}/api/iot/readings
 *     X-Device-Key: <device key>
 *
 * Libraries (Arduino IDE > Library Manager):
 *   Adafruit BME280 Library, Adafruit Unified Sensor, BH1750 (Christopher Laws)
 *
 * Wiring used below (change to match your board):
 *   Capacitive soil probe  AO -> GPIO0 (ADC1_CH0), VCC 3V3, GND
 *   BME280                 SDA -> GPIO4, SCL -> GPIO5, VCC 3V3, GND (I2C 0x76)
 *   BH1750                 SDA -> GPIO4, SCL -> GPIO5, VCC 3V3, GND (I2C 0x23)
 *
 * This sketch has NOT been tested on physical hardware. Check your pinout,
 * calibrate the soil probe, and confirm sensor addresses with an I2C scanner.
 * NTP is used for the ISO 8601 UTC timestamp the backend validates.
 *
 * Missing sensors are handled honestly: a metric whose sensor failed is
 * OMITTED from the JSON payload (never sent as NaN or a made-up value). The
 * backend stores the reading with quality = 'partial' and lists the missing
 * fields.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <time.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BME280.h>
#include <BH1750.h>

// ─── configure these ───────────────────────────────────────────────
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Full endpoint of your FastAPI backend (no trailing slash on the host).
// Local development example: http://192.168.1.20:8000/api/iot/readings
const char* API_URL    = "http://YOUR-SERVER:8000/api/iot/readings";
const char* DEVICE_KEY = "pcxp_REPLACE_WITH_THE_KEY_SHOWN_ONCE_IN_SETUP";
const char* DEVICE_ID  = "plantcare_001";
const char* PLANT_ID   = "REPLACE_WITH_YOUR_PLANT_UUID";

// ─── configurable pins and calibration ─────────────────────────────
const int  SOIL_PIN       = 0;      // ADC1 channel 0
const int  I2C_SDA_PIN    = 4;
const int  I2C_SCL_PIN    = 5;
const uint8_t BME_ADDRESS = 0x76;   // some boards are 0x77
const uint8_t BH1750_ADDRESS = 0x23;
const long SEND_INTERVAL  = 300000; // 5 minutes
const int  SOIL_DRY_RAW   = 2900;   // calibration: probe in dry air
const int  SOIL_WET_RAW   = 1200;   // calibration: probe in water
const int  MAX_RETRIES    = 3;

Adafruit_BME280 bme;
BH1750 lightMeter(BH1750_ADDRESS);
bool bmeOk = false;
bool lightOk = false;
unsigned long lastSend = 0;

float readSoilPercent() {
  long total = 0;
  for (int i = 0; i < 16; i++) { total += analogRead(SOIL_PIN); delay(8); }
  float raw = total / 16.0;
  float pct = (SOIL_DRY_RAW - raw) * 100.0 / (SOIL_DRY_RAW - SOIL_WET_RAW);
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return pct;
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.print("Connecting to Wi-Fi");
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  Serial.println(WiFi.status() == WL_CONNECTED ? " connected" : " FAILED - will retry");
}

// ISO 8601 UTC timestamp, e.g. 2026-01-31T08:15:00Z. Returns false until NTP syncs.
bool isoUtcNow(char* out, size_t len) {
  time_t now = time(nullptr);
  if (now < 1600000000) return false; // clock not set yet
  struct tm timeinfo;
  gmtime_r(&now, &timeinfo);
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return true;
}

// Builds the JSON payload, leaving out any metric whose sensor failed.
String buildPayload(const char* timestamp) {
  String json = "{";
  json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  json += "\"plant_id\":\"" + String(PLANT_ID) + "\",";
  json += "\"soil_moisture\":" + String(readSoilPercent(), 1) + ",";

  if (bmeOk) {
    float temperature = bme.readTemperature();
    float humidity = bme.readHumidity();
    if (!isnan(temperature)) json += "\"temperature\":" + String(temperature, 1) + ",";
    if (!isnan(humidity))    json += "\"humidity\":" + String(humidity, 1) + ",";
  } else {
    Serial.println("BME280 unavailable - temperature/humidity omitted from payload");
  }

  if (lightOk) {
    float lux = lightMeter.readLightLevel();
    if (lux >= 0) json += "\"light_intensity\":" + String(lux, 0) + ",";
    else Serial.println("BH1750 returned an error value - light omitted from payload");
  } else {
    Serial.println("BH1750 unavailable - light omitted from payload");
  }

  json += "\"timestamp\":\"" + String(timestamp) + "\"}";
  return json;
}

bool sendReading() {
  char timestamp[24];
  if (!isoUtcNow(timestamp, sizeof(timestamp))) {
    Serial.println("Clock not synced yet - skipping this cycle");
    return false;
  }

  String payload = buildPayload(timestamp);

  for (int attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (WiFi.status() != WL_CONNECTED) connectWifi();
    if (WiFi.status() != WL_CONNECTED) {
      delay(2000 * attempt);
      continue;
    }

    HTTPClient http;
    http.begin(API_URL);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", DEVICE_KEY);
    http.setTimeout(10000);

    int status = http.POST((uint8_t*)payload.c_str(), payload.length());
    String body = http.getString();
    http.end();
    Serial.printf("POST attempt %d -> %d %s\n", attempt, status, body.c_str());

    // 201 stored · 200 duplicate payload · 401 bad key · 403 inactive device
    // 404 unknown plant · 409 conflicting reading · 422 validation error
    if (status == 201 || status == 200) return true;
    // 4xx answers are the server's verdict; retrying the same payload will not change it.
    if (status >= 400 && status < 500) return false;
    delay(3000 * attempt); // network / 5xx: exponential-ish backoff
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  delay(400);
  analogReadResolution(12);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);

  bmeOk = bme.begin(BME_ADDRESS);
  if (!bmeOk) Serial.println("BME280 not found - check wiring and address (0x76/0x77)");
  lightOk = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  if (!lightOk) Serial.println("BH1750 not found - check wiring and address (0x23)");

  connectWifi();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

void loop() {
  connectWifi();
  if (millis() - lastSend > SEND_INTERVAL) {
    if (WiFi.status() == WL_CONNECTED) sendReading();
    lastSend = millis();
  }
  delay(1000);
}