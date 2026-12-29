# Migration from the previous hosted platform

This document maps every entity from the previous Base44 workspace to the new
Supabase schema, explains how to bring exported records over, and lists what
cannot be migrated.

## 1. Entity → table mapping

| Previous entity | Supabase table | Field notes |
| --- | --- | --- |
| `Plant` | `plants` | `created_by_id` → `user_id`; keep name, species, location, image_url, care_notes, growth_stage, health_status, health_reason, last_reading_at, date_added |
| `PlantThreshold` | `plant_species` | same range columns; `species` unique |
| `Device` | `devices` | `api_key_hash` copied as-is (same SHA-256 hex of the `pcxp_…` key); `created_by_id` → `user_id` |
| `SensorReading` | `sensor_readings` | `owner_id` → `user_id`; `source` values `iot`/`sample` become `device`/`sample` |
| `PlantAlert` | `plant_alerts` | `owner_id` → `user_id`; same enum values |
| `PlantHealthAssessment` (not in old schema; derived) | `plant_health_assessments` | new table; old assessments were not stored separately |
| `CareActivity` | `care_activities` | `created_by_id` → `user_id` |
| `XPTransaction` | `xp_transactions` | `owner_id` → `user_id`; XP totals are also recomputed from activities |
| `Achievement` | `achievements` | same names/criteria/sort order (also seeded) |
| `UserAchievement` | `user_achievements` | `owner_id` → `user_id`; achievements are re-awarded automatically when criteria are met |
| `UserSettings` | `user_settings` | `created_by_id` → `user_id` |
| `KnowledgeDoc` | `knowledge_documents` | `user_id` null = shared; chunks must be regenerated |
| `KnowledgeChunk` | `knowledge_chunks` | old 64-dim hashed vectors are **not** compatible; re-ingest to create pgvector embeddings |
| `ChatMessage` | `chat_sessions` + `chat_messages` | new session grouping; not imported by the script |
| `Dataset` | `datasets` | metadata only (CSV files were never stored) |
| `MLModel` | `ml_models` | **retrain**: old JS model JSON is not compatible with scikit-learn artifacts |
| `PlantPrediction` | `plant_predictions` | old predictions from the JS model are not imported; new ones are produced by the Python model |

## 2. User migration plan (no passwords)

Passwords from the previous platform are never exported, transferred or
reused. For each person:

1. They sign up through Supabase Auth in the new app (email + password or a
   Supabase provider you enable). The sign-up trigger creates `profiles` and
   `user_settings`.
2. Export that user's records from the old workspace as CSV (one file per
   entity, e.g. `Plant.csv`, `SensorReading.csv`, …).
3. Import them against their new account by email (below). Records are matched
   to the Supabase user id found in `profiles` by email.
4. Tell users to delete the old app bookmark and use the new URL. Nothing in the
   old workspace needs to stay online once data is verified.

## 3. CSV import scripts

`backend/scripts/import_legacy_csv.py` (run from `backend/` with the venv
active). The `id` column in each export is used only to build a legacy → new
plant id map; new UUIDs are generated in Supabase.

```powershell
# 1. plants first (writes plant_map.json mapping old plant ids → new UUIDs)
python scripts\import_legacy_csv.py --table plants --file exports\Plant.csv --email user@example.com --map-out plant_map.json
# 2. child tables
python scripts\import_legacy_csv.py --table sensor_readings --file exports\SensorReading.csv --email user@example.com --plant-map plant_map.json
python scripts\import_legacy_csv.py --table plant_alerts --file exports\PlantAlert.csv --email user@example.com --plant-map plant_map.json
python scripts\import_legacy_csv.py --table care_activities --file exports\CareActivity.csv --email user@example.com --plant-map plant_map.json
python scripts\import_legacy_csv.py --table devices --file exports\Device.csv --email user@example.com --plant-map plant_map.json
# 3. shared knowledge documents (no email needed; chunks created afterwards)
python scripts\import_legacy_csv.py --table knowledge_documents --file exports\KnowledgeDoc.csv
# 4. per-user preferences
python scripts\import_legacy_csv.py --table user_settings --file exports\UserSettings.csv --email user@example.com
# 5. embeddings for imported knowledge documents (needs EMBEDDINGS_API_KEY)
python scripts\ingest_knowledge.py
```

Import notes:

- Re-running is safe: duplicates are skipped by natural keys (plant name per
  user, reading plant+timestamp, alert message, device_id, document title).
- `sensor_readings.source` is mapped: `iot` → `device`, `sample` → `sample`.
- Imported devices keep their `api_key_hash`, so existing `pcxp_…` keys keep
  working — but the firmware must be updated to the new URL
  (`/api/iot/readings`) and must now include `timestamp` (ISO 8601 UTC).
- `care_activities` feed the dashboard XP total, so `xp_transactions` rows are
  not imported separately.
- The script does not create Supabase Auth users.

## 4. Features preserved

Immersive animated dashboard (hero plant, reveals, live/awaiting/simulation
states, sensor cards with species ranges, plants, alerts, journey, analytics,
assistant card, XP), My Plants with search/filter/add/edit/delete, plant detail
with health reasoning and readings chart, sensor monitoring with sample
readings, health & alerts with resolve and re-evaluate, AI assistant with plant
context and cited sources, growth history, ML lab (now Python), XP and
achievements with daily dedupe, settings/profile, device registration with
one-time keys, ESP32 firmware, species ranges and achievement seeds.

## 5. Features that need new configuration

- Supabase project, migrations and bucket (Section 1 of `LOCAL_SETUP.md`).
- Embeddings and LLM keys for retrieval and answers (`RAG_SETUP.md`).
- Email/push notifications: preferences are stored; delivery is not implemented.
- Firmware URL, key and NTP-synced timestamp (`IOT_SETUP.md`).
- Any external sensor/plant API integration from the old platform (e.g. plant
  species lookup) is not part of this codebase and would need its own keys.

## 6. Records that could not be migrated

- **Passwords / sessions** — never transferable; users sign up again.
- **ML models and their JSON artifacts** — incompatible; retrain from the
  original CSV datasets in the ML Lab.
- **Old predictions** — produced by the JS model; not meaningful for the new
  artifacts.
- **Knowledge chunks / vectors** — the old hashed 64-dim vectors are replaced by
  pgvector embeddings; re-ingest documents.
- **Chat messages** — stored in the old `ChatMessage` entity; the script does not
  import them (they can be added manually to `chat_messages` if needed).
- **Dataset metadata** (`Dataset`) — optional and not imported by the script.
- **Base44-specific records** (users, invites, platform workflows, file storage
  references) — no equivalent; nothing references them after migration.
