"""Plant health rule tests (pure functions, no database)."""

from datetime import datetime, timedelta, timezone

from app.services.health import FALLBACK_THRESHOLD, assess

THRESHOLD = {
    "species": "Monstera deliciosa",
    "min_soil_moisture": 30,
    "max_soil_moisture": 60,
    "min_temperature": 18,
    "max_temperature": 29,
    "min_humidity": 50,
    "max_humidity": 70,
    "min_light": 400,
    "max_light": 8000,
}

NOW = datetime(2026, 1, 31, 12, 0, tzinfo=timezone.utc)


def reading(**overrides):
    base = {
        "soil_moisture": 45.0,
        "temperature": 22.0,
        "humidity": 60.0,
        "light_intensity": 2000.0,
        "recorded_at": NOW - timedelta(minutes=5),
    }
    base.update(overrides)
    return base


def test_in_range_reading_is_healthy():
    result = assess(reading(), THRESHOLD, now=NOW)
    assert result["status"] == "healthy"
    assert result["issues"] == []
    assert result["used_fallback"] is False


def test_missing_reading_is_unknown_not_healthy():
    result = assess(None, THRESHOLD, now=NOW)
    assert result["status"] == "unknown"
    assert "No sensor reading" in result["summary"]


def test_stale_reading_is_flagged():
    result = assess(reading(recorded_at=NOW - timedelta(hours=6)), THRESHOLD, now=NOW)
    assert result["status"] == "warning"
    assert any(issue["alert_type"] == "stale_data" for issue in result["issues"])


def test_missing_metric_is_never_filled_in():
    result = assess(reading(humidity=None), THRESHOLD, now=NOW)
    assert result["status"] == "warning"
    assert any(issue["metric"] == "Humidity" and issue["observed_value"] is None for issue in result["issues"])


def test_out_of_range_metric_warns_and_far_out_is_critical():
    warning = assess(reading(soil_moisture=28.0), THRESHOLD, now=NOW)
    assert warning["status"] == "warning"
    critical = assess(reading(soil_moisture=5.0), THRESHOLD, now=NOW)
    assert critical["status"] == "critical"


def test_unconfigured_species_uses_labelled_fallback():
    result = assess(reading(), None, now=NOW)
    assert result["used_fallback"] is True
    assert "fallback" in result["summary"].lower()
    assert FALLBACK_THRESHOLD["species"] == "unlisted species"