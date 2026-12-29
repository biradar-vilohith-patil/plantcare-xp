# IoT setup — ESP32-C3 node

## Hardware

- ESP32-C3 board (Wi-Fi, 2.4 GHz)
- Capacitive soil moisture probe (analog output)
- BME280 temperature + humidity sensor (I²C, default address 0x76)
- BH1750 light sensor (I²C, default address 0x23)

## Wiring used by the example sketch

| Sensor | Pin | Notes |
| --- | --- | --- |
| Soil probe AO | GPIO0 (ADC1_CH0) | VCC 3V3, GND |
| BME280 SDA / SCL | GPIO4 / GPIO5 | VCC 3V3, GND |
| BH1750 SDA / SCL | GPIO4 / GPIO5 | VCC 3V3, GND |

Change the pins in the sketch to match your board. Run an I²C scanner to confirm
the addresses. The sketch has **not** been tested on physical hardware.

## 1. Register the device

In the app: **Setup & Docs → Add a device**. Choose the plant, optionally set a
device ID (letters, digits, `_`, `-`), and register. Copy the key shown once — it
looks like `pcxp_…`. Only its SHA-256 hash is stored; it cannot be recovered.

## 2. Flash the firmware

Open `iot/esp32_c3/plantcare_firmware.ino` in the Arduino IDE with the ESP32
board package. Install libraries: *Adafruit BME280 Library*, *Adafruit Unified
Sensor*, *BH1750* (Christopher Laws).

Set at the top of the file:

```cpp
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* API_URL       = "http://192.168.1.20:8000/api/iot/readings";
const char* DEVICE_KEY    = "pcxp_REPLACE_WITH_THE_KEY_SHOWN_ONCE_IN_SETUP";
const char* DEVICE_ID     = "plantcare_001";
const char* PLANT_ID      = "REPLACE_WITH_YOUR_PLANT_UUID";
```

The node syncs time over NTP and sends an ISO 8601 UTC timestamp. If the clock
is not synced yet, it skips the cycle rather than sending an invalid timestamp.
Readings are posted every 5 minutes (`SEND_INTERVAL`). A sensor that fails to
respond is left out of the JSON (never sent as `NaN`), so the backend stores the
reading with `quality = partial` and the missing metrics as `NULL`. The board
reconnects Wi-Fi automatically and retries a failed POST with backoff.

## 3. Endpoint contract

`POST /api/iot/readings` with header `X-Device-Key: <key>` and JSON:

```json
{
  "device_id": "plantcare_001",
  "plant_id": "0b1f…-uuid",
  "soil_moisture": 42.5,
  "temperature": 22.1,
  "humidity": 58.0,
  "light_intensity": 820,
  "timestamp": "2026-01-31T08:15:00Z"
}
```

| Status | Meaning |
| --- | --- |
| 201 | stored; response includes health assessment, alert counts, prediction or `prediction_note` |
| 200 | duplicate payload (same device + timestamp + values) — safe retry |
| 401 | unknown `device_id` or bad key |
| 403 | device marked inactive |
| 404 | plant not found for this device |
| 409 | different values already stored for this device + timestamp |
| 422 | validation failure (range, future/old timestamp, plant mismatch) — reason is stored on the device as `last_error` |

Validation ranges: soil 0–100 %, temperature −40–85 °C, humidity 0–100 %, light
0–200000 lx. At least one measurement is required. Missing metrics are stored as
NULL with `quality = partial`.

After storing: species-range health assessment → alert upsert/resolve → active
ML model inference (if a model is active) → prediction stored with
`trigger = reading`.

## 4. Calibrate the soil probe

1. Read the raw ADC value in dry air → `SOIL_DRY_RAW`.
2. Read the raw ADC value in a cup of water → `SOIL_WET_RAW`.
3. Readings in between are mapped linearly to 0–100 %.

Capacitive probes report relative moisture; treat thresholds as guidance and
confirm with the species ranges in the app.

## 5. Test without hardware

- In the app: open a plant → **Simulate reading** (stored with `source = sample`).
- **Python simulator** (posts the same JSON shape as the firmware, with an extra
  `X-Simulator: true` header so rows are stored as `source = sample`):

  ```bash
  python iot/simulator/simulate_sensor.py \
    --api-url http://localhost:8000 --device-id plantcare_001 \
    --plant-id YOUR_PLANT_UUID --device-key pcxp_YOUR_KEY \
    --profile dry --count 3 --interval 5
  ```

  Profiles: `healthy`, `dry`, `overwatered`, `hot`, `cold`, `dark`, `bright`,
  `random`. Use `--omit humidity` to check missing-sensor handling.
- Or curl the endpoint with a registered key:

```powershell
$body = @{
  device_id = "plantcare_001"
  plant_id  = "YOUR_PLANT_UUID"
  soil_moisture = 42.5
  temperature = 22.1
  humidity = 58.0
  light_intensity = 820
  timestamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/iot/readings" `
  -Headers @{ "X-Device-Key" = "pcxp_YOUR_KEY" } `
  -ContentType "application/json" -Body $body
```

```bash
curl -X POST http://localhost:8000/api/iot/readings \
  -H "Content-Type: application/json" -H "X-Device-Key: pcxp_YOUR_KEY" \
  -d '{"device_id":"plantcare_001","plant_id":"YOUR_PLANT_UUID","soil_moisture":42.5,"temperature":22.1,"humidity":58,"light_intensity":820,"timestamp":"2026-01-31T08:15:00Z"}'
```

If the phone/board cannot reach `localhost`, use your computer's LAN IP in
`API_URL` and ensure the backend listens on `0.0.0.0` (`uvicorn app.main:app
--host 0.0.0.0 --reload`) and the firewall allows port 8000.

## 6. Troubleshooting

- **401** — key does not match the hash; register a new device and re-flash.
- **422 timestamp** — NTP blocked on your network; allow UDP 123 or sync the
  board clock before sending.
- **422 plant mismatch** — the payload's `plant_id` differs from the plant the
  device was registered for.
- **No reading appears** — check the device's `last_error` in Setup & Docs.
