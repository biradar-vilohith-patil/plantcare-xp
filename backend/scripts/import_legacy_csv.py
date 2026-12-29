"""Import CSV exports from the previous hosted platform into the Supabase tables.

Run from backend/:
    python scripts/import_legacy_csv.py --table plants --file exports/Plant.csv --email you@example.com --map-out plant_map.json
    python scripts/import_legacy_csv.py --table sensor_readings --file exports/SensorReading.csv --email you@example.com --plant-map plant_map.json
    python scripts/import_legacy_csv.py --table plant_alerts --file exports/PlantAlert.csv --email you@example.com --plant-map plant_map.json
    python scripts/import_legacy_csv.py --table care_activities --file exports/CareActivity.csv --email you@example.com --plant-map plant_map.json
    python scripts/import_legacy_csv.py --table devices --file exports/Device.csv --email you@example.com --plant-map plant_map.json
    python scripts/import_legacy_csv.py --table knowledge_documents --file exports/KnowledgeDoc.csv
    python scripts/import_legacy_csv.py --table user_settings --file exports/UserSettings.csv --email you@example.com

Notes:
- Users are NOT imported with passwords. Each person signs up through Supabase Auth,
  then their records are imported against that account's email.
- Plants are imported first; --map-out writes legacy_id -> new_uuid so child tables resolve.
- ML models trained in the previous stack cannot be migrated; retrain from CSV in the ML Lab.
"""

import argparse
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.database.models import (  # noqa: E402
    CareActivity,
    Device,
    KnowledgeDocument,
    Plant,
    PlantAlert,
    Profile,
    SensorReading,
    UserSettings,
)
from app.database.session import SessionLocal  # noqa: E402


def parse_dt(value):
    text_value = (value or "").strip()
    if not text_value:
        return None
    try:
        iso = text_value[:-1] + "+00:00" if text_value.endswith("Z") else text_value
        parsed = datetime.fromisoformat(iso)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def parse_float(value):
    try:
        return float(value) if value is not None and str(value).strip() != "" else None
    except ValueError:
        return None


def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def text(row, key):
    return (row.get(key) or "").strip()


def load_plant_map(path):
    return json.loads(Path(path).read_text(encoding="utf-8")) if path else {}


def find_user_id(db, email):
    profile = db.execute(select(Profile).where(Profile.email == email)).scalars().first() if email else None
    if profile is None:
        raise SystemExit(f"No Supabase profile found for {email!r}. Ask the user to sign up in the app first.")
    return profile.id


def import_plants(db, rows, user_id, map_out):
    mapping, inserted, skipped = {}, 0, 0
    for row in rows:
        legacy_id = text(row, "id")
        name = text(row, "name") or "Unnamed plant"
        existing = db.execute(select(Plant).where(Plant.user_id == user_id, Plant.name == name)).scalars().first()
        if existing is not None:
            if legacy_id:
                mapping[legacy_id] = str(existing.id)
            skipped += 1
            continue
        plant = Plant(
            user_id=user_id,
            name=name,
            species=text(row, "species") or None,
            location=text(row, "location") or None,
            image_url=text(row, "image_url") or None,
            care_notes=text(row, "care_notes") or None,
            growth_stage=text(row, "growth_stage") or "unknown",
            health_status=text(row, "health_status") or "unknown",
            health_reason=text(row, "health_reason") or None,
            last_reading_at=parse_dt(row.get("last_reading_at")),
            date_added=parse_dt(row.get("date_added")) or datetime.now(timezone.utc),
        )
        db.add(plant)
        db.flush()
        if legacy_id:
            mapping[legacy_id] = str(plant.id)
        inserted += 1
    db.commit()
    if map_out:
        Path(map_out).write_text(json.dumps(mapping, indent=2), encoding="utf-8")
    print(f"plants: inserted {inserted}, skipped {skipped}, mapped {len(mapping)}")


def import_readings(db, rows, user_id, plant_map):
    inserted = skipped = 0
    for row in rows:
        plant_id = plant_map.get(text(row, "plant_id"))
        recorded_at = parse_dt(row.get("recorded_at"))
        if not plant_id or recorded_at is None:
            skipped += 1
            continue
        duplicate = db.execute(
            select(SensorReading.id).where(
                SensorReading.plant_id == plant_id, SensorReading.recorded_at == recorded_at
            )
        ).first()
        if duplicate:
            skipped += 1
            continue
        db.add(
            SensorReading(
                user_id=user_id,
                plant_id=plant_id,
                device_id=text(row, "device_id") or None,
                soil_moisture=parse_float(row.get("soil_moisture")),
                temperature=parse_float(row.get("temperature")),
                humidity=parse_float(row.get("humidity")),
                light_intensity=parse_float(row.get("light_intensity")),
                recorded_at=recorded_at,
                source="sample" if text(row, "source") == "sample" else "device",
                quality="partial" if text(row, "quality") == "partial" else "ok",
                missing_fields=text(row, "missing_fields") or None,
            )
        )
        inserted += 1
    db.commit()
    print(f"sensor_readings: inserted {inserted}, skipped {skipped}")


def import_alerts(db, rows, user_id, plant_map):
    inserted = skipped = 0
    for row in rows:
        plant_id = plant_map.get(text(row, "plant_id"))
        if not plant_id:
            skipped += 1
            continue
        message = text(row, "message") or "Imported alert"
        duplicate = db.execute(
            select(PlantAlert.id).where(PlantAlert.plant_id == plant_id, PlantAlert.message == message)
        ).first()
        if duplicate:
            skipped += 1
            continue
        db.add(
            PlantAlert(
                user_id=user_id,
                plant_id=plant_id,
                plant_name=text(row, "plant_name") or None,
                alert_type=text(row, "alert_type") or "stale_data",
                severity="critical" if text(row, "severity") == "critical" else "warning",
                message=message,
                metric=text(row, "metric") or None,
                observed_value=parse_float(row.get("observed_value")),
                expected_range=text(row, "expected_range") or None,
                is_resolved=text(row, "is_resolved").lower() == "true",
                resolved_at=parse_dt(row.get("resolved_at")),
            )
        )
        inserted += 1
    db.commit()
    print(f"plant_alerts: inserted {inserted}, skipped {skipped}")


def import_activities(db, rows, user_id, plant_map):
    inserted = skipped = 0
    for row in rows:
        activity_type = text(row, "activity_type")
        if not activity_type:
            skipped += 1
            continue
        db.add(
            CareActivity(
                user_id=user_id,
                plant_id=plant_map.get(text(row, "plant_id")),
                plant_name=text(row, "plant_name") or None,
                activity_type=activity_type,
                description=text(row, "description") or None,
                completed_at=parse_dt(row.get("completed_at")) or datetime.now(timezone.utc),
                xp_awarded=int(parse_float(row.get("xp_awarded")) or 0),
                dedupe_key=text(row, "dedupe_key") or None,
            )
        )
        inserted += 1
    db.commit()
    print(f"care_activities: inserted {inserted}, skipped {skipped} (XP totals are recomputed from these rows)")


def import_devices(db, rows, user_id, plant_map):
    inserted = skipped = 0
    for row in rows:
        device_id, api_key_hash = text(row, "device_id"), text(row, "api_key_hash")
        if not device_id or not api_key_hash:
            skipped += 1
            continue
        if db.execute(select(Device.id).where(Device.device_id == device_id)).first():
            skipped += 1
            continue
        db.add(
            Device(
                user_id=user_id,
                plant_id=plant_map.get(text(row, "plant_id")),
                device_id=device_id,
                device_name=text(row, "device_name") or None,
                status="inactive" if text(row, "status") == "inactive" else "active",
                key_prefix=text(row, "key_prefix") or None,
                api_key_hash=api_key_hash,
                last_seen_at=parse_dt(row.get("last_seen_at")),
                notes=text(row, "notes") or None,
            )
        )
        inserted += 1
    db.commit()
    print(f"devices: inserted {inserted}, skipped {skipped} (existing device keys keep working; hashes are unchanged)")


def import_knowledge(db, rows):
    inserted = skipped = 0
    for row in rows:
        title, content = text(row, "title"), text(row, "content")
        if not title or not content:
            skipped += 1
            continue
        if db.execute(select(KnowledgeDocument.id).where(KnowledgeDocument.title == title)).first():
            skipped += 1
            continue
        db.add(
            KnowledgeDocument(
                user_id=None,
                title=title,
                content=content,
                species=text(row, "species") or None,
                source_url=text(row, "source_url") or None,
                license_note=text(row, "license_note") or None,
            )
        )
        inserted += 1
    db.commit()
    print(f"knowledge_documents: inserted {inserted}, skipped {skipped}. Run scripts/ingest_knowledge.py to embed them.")


def import_settings(db, rows, user_id):
    updated = 0
    for row in rows:
        settings_row = db.execute(select(UserSettings).where(UserSettings.user_id == user_id)).scalars().first()
        if settings_row is None:
            settings_row = UserSettings(user_id=user_id)
            db.add(settings_row)
        settings_row.garden_name = text(row, "garden_name") or None
        settings_row.bio = text(row, "bio") or None
        settings_row.notify_alerts = text(row, "notify_alerts").lower() != "false"
        settings_row.notify_email = text(row, "notify_email").lower() == "true"
        settings_row.weekly_summary = text(row, "weekly_summary").lower() != "false"
        settings_row.appearance = text(row, "appearance") if text(row, "appearance") in {"light", "system"} else "light"
        settings_row.units = text(row, "units") if text(row, "units") in {"metric", "imperial"} else "metric"
        updated += 1
    db.commit()
    print(f"user_settings: updated {updated}")


def main():
    parser = argparse.ArgumentParser(description="Import exported CSV rows into Supabase.")
    parser.add_argument(
        "--table",
        required=True,
        choices=["plants", "sensor_readings", "plant_alerts", "care_activities", "devices", "knowledge_documents", "user_settings"],
    )
    parser.add_argument("--file", required=True)
    parser.add_argument("--email", help="Account email that owns the imported records (required for personal tables)")
    parser.add_argument("--map-out", help="Where to write the legacy->new plant id map (plants only)")
    parser.add_argument("--plant-map", help="JSON file written by the plants import")
    args = parser.parse_args()

    rows = read_csv(args.file)
    db = SessionLocal()
    try:
        if args.table == "knowledge_documents":
            import_knowledge(db, rows)
            return
        user_id = find_user_id(db, args.email)
        if args.table == "plants":
            import_plants(db, rows, user_id, args.map_out)
        elif args.table == "sensor_readings":
            import_readings(db, rows, user_id, load_plant_map(args.plant_map))
        elif args.table == "plant_alerts":
            import_alerts(db, rows, user_id, load_plant_map(args.plant_map))
        elif args.table == "care_activities":
            import_activities(db, rows, user_id, load_plant_map(args.plant_map))
        elif args.table == "devices":
            import_devices(db, rows, user_id, load_plant_map(args.plant_map))
        elif args.table == "user_settings":
            import_settings(db, rows, user_id)
    finally:
        db.close()


if __name__ == "__main__":
    main()