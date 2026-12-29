"""PlantCare XP — ESP32-C3 sensor simulator.

Sends device-shaped JSON payloads to the real IoT ingestion endpoint so the
whole pipeline (FastAPI -> Supabase -> health rules -> ML inference ->
dashboard -> RAG) can be tested before physical hardware exists.

Every payload carries the header `X-Simulator: true`, so the backend stores
the row with source = 'sample' and the dashboard labels it "Simulation mode"
instead of "Live device data".

Usage (from the plantcare-xp/ folder):

    python iot/simulator/simulate_sensor.py \
        --api-url http://localhost:8000 \
        --device-id plantcare_001 \
        --plant-id <PLANT_UUID> \
        --device-key pcxp_<KEY_SHOWN_AT_REGISTRATION> \
        --count 5 --interval 10

Profiles: healthy (inside the configured ranges), dry, overwatered, hot,
cold, dark, bright, random. Use --omit humidity to test missing-sensor
handling. Press Ctrl+C to stop.
"""

import argparse
import json
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

PROFILES = {
    "healthy": {"soil_moisture": (38, 55), "temperature": (20, 26), "humidity": (52, 66), "light_intensity": (1500, 5000)},
    "dry": {"soil_moisture": (8, 20), "temperature": (20, 27), "humidity": (40, 55), "light_intensity": (1500, 5000)},
    "overwatered": {"soil_moisture": (78, 92), "temperature": (19, 24), "humidity": (60, 75), "light_intensity": (800, 2500)},
    "hot": {"soil_moisture": (35, 50), "temperature": (33, 38), "humidity": (30, 45), "light_intensity": (3000, 9000)},
    "cold": {"soil_moisture": (35, 50), "temperature": (8, 14), "humidity": (45, 60), "light_intensity": (1000, 4000)},
    "dark": {"soil_moisture": (40, 55), "temperature": (19, 24), "humidity": (50, 65), "light_intensity": (40, 180)},
    "bright": {"soil_moisture": (35, 50), "temperature": (22, 29), "humidity": (45, 60), "light_intensity": (25000, 60000)},
    "random": {"soil_moisture": (5, 95), "temperature": (8, 40), "humidity": (20, 85), "light_intensity": (20, 40000)},
}

METRICS = ("soil_moisture", "temperature", "humidity", "light_intensity")


def build_payload(args, profile: dict) -> dict:
    payload = {
        "device_id": args.device_id,
        "plant_id": args.plant_id,
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    for metric in METRICS:
        if metric in args.omit:
            continue
        low, high = profile[metric]
        value = random.uniform(low, high)
        payload[metric] = round(value, 1) if metric != "light_intensity" else int(value)
    return payload


def post(api_url: str, payload: dict, device_key: str, timeout: int, retries: int) -> tuple[int | None, str]:
    url = api_url.rstrip("/") + "/api/iot/readings"
    body = json.dumps(payload).encode("utf-8")
    last_error = ""
    for attempt in range(1, retries + 1):
        request = urllib.request.Request(
            url,
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "X-Device-Key": device_key,
                "X-Simulator": "true",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.status, response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")
            # 4xx answers are the server's verdict, not a transient network fault.
            if exc.code < 500:
                return exc.code, detail
            last_error = f"HTTP {exc.code}: {detail}"
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = str(exc)
        if attempt < retries:
            backoff = 2 ** (attempt - 1)
            print(f"  attempt {attempt} failed ({last_error}); retrying in {backoff}s", file=sys.stderr)
            time.sleep(backoff)
    return None, last_error


def main() -> int:
    parser = argparse.ArgumentParser(description="Send simulated PlantCare XP sensor readings.")
    parser.add_argument("--api-url", default="http://localhost:8000")
    parser.add_argument("--device-id", required=True)
    parser.add_argument("--plant-id", required=True, help="Plant UUID the device is registered for")
    parser.add_argument("--device-key", required=True, help="Device API key shown once at registration")
    parser.add_argument("--profile", default="healthy", choices=sorted(PROFILES))
    parser.add_argument("--count", type=int, default=1, help="Number of readings to send (0 = run until stopped)")
    parser.add_argument("--interval", type=float, default=0, help="Seconds between readings")
    parser.add_argument("--omit", action="append", default=[], choices=METRICS, help="Leave a metric out of the payload")
    parser.add_argument("--timeout", type=int, default=15)
    parser.add_argument("--retries", type=int, default=3)
    args = parser.parse_args()

    profile = PROFILES[args.profile]
    sent = 0
    while args.count == 0 or sent < args.count:
        payload = build_payload(args, profile)
        status, text = post(args.api_url, payload, args.device_key, args.timeout, args.retries)
        label = {
            201: "stored",
            200: "duplicate (already stored)",
            401: "REJECTED: invalid device key",
            403: "REJECTED: device inactive",
            404: "REJECTED: plant not found for this device",
            409: "REJECTED: conflicting reading at this timestamp",
            422: "REJECTED: validation error",
        }.get(status, "no response (backend unreachable?)")
        print(f"[{sent + 1}] {payload['timestamp']} -> {status} {label}")
        if status is not None and status >= 400:
            print(f"    {text[:300]}")
        sent += 1
        if args.count == 0 or sent < args.count:
            time.sleep(args.interval)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nStopped.")