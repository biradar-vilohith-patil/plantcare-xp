"""Device key and IoT payload tests (pure functions, no database)."""

import pytest
from pydantic import ValidationError

from app.iot.security import (
    generate_device_id,
    generate_device_key,
    hash_device_key,
    verify_device_key,
)
from app.schemas.iot import IoTReadingPayload


def test_generated_key_is_hashed_not_stored_plain():
    key = generate_device_key()
    assert key.startswith("pcxp_")
    digest = hash_device_key(key)
    assert digest != key
    assert len(digest) == 64


def test_verify_device_key_accepts_match_and_rejects_others():
    key = generate_device_key()
    digest = hash_device_key(key)
    assert verify_device_key(key, digest)
    assert not verify_device_key("pcxp_wrong", digest)
    assert not verify_device_key(None, digest)
    assert not verify_device_key(key, None)


def test_device_id_shape():
    assert generate_device_id().startswith("plantcare_")


def test_reading_payload_requires_timestamp_and_device():
    with pytest.raises(ValidationError):
        IoTReadingPayload(device_id="x", plant_id="00000000-0000-4000-8000-000000000001")


def test_reading_payload_allows_missing_sensor_values():
    payload = IoTReadingPayload(
        device_id="plantcare_001",
        plant_id="00000000-0000-4000-8000-000000000001",
        soil_moisture=41.5,
        timestamp="2026-01-31T08:15:00Z",
    )
    assert payload.soil_moisture == 41.5
    assert payload.temperature is None
    assert payload.humidity is None
    assert payload.light_intensity is None