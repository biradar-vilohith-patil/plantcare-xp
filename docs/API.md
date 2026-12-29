# API reference

Base URL: `http://localhost:8000` (interactive docs at `/docs`).

All endpoints except `GET /api/health` and `POST /api/iot/readings` require
`Authorization: Bearer <supabase_access_token>`. Errors use FastAPI's shape:
`{"detail": "message"}` (validation errors: `{"detail": [{"msg": ...}]}`).

## Health & account

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/health` | — | `{status: "ok"}` |
| GET | `/api/me` | — | `{user, profile, settings}` (creates rows if missing) |
| PATCH | `/api/me` | `full_name, avatar_url, garden_name, bio, notify_alerts, notify_email, weekly_summary, appearance, units` (all optional) | updated `{user, profile, settings}` |

## Plants & species

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/species` | — | list of species ranges |
| GET | `/api/plants` | — | plants with `latest_reading` and `open_alerts` |
| POST | `/api/plants` | `{name, species?, location?, image_url?, care_notes?, growth_stage?}` | plant |
| GET | `/api/plants/{id}` | — | plant, latest reading, threshold, readings (200), alerts, activities, assessments, predictions, devices |
| PATCH | `/api/plants/{id}` | any plant field | plant |
| DELETE | `/api/plants/{id}` | — | `{deleted: true}` |
| POST | `/api/plants/{id}/evaluate` | — | plant, assessment, alerts created/resolved |
| POST | `/api/plants/{id}/simulate-reading` | — | sample reading (`source = sample`), assessment, prediction or `prediction_note` |
| GET | `/api/plants/{id}/readings` | `days` (1–365, default 30) | readings ascending |

## Devices

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/devices` | — | devices (never includes the key hash) |
| POST | `/api/devices` | `{plant_id, device_name?, device_id?}` | `{device, api_key}` — key shown once |
| DELETE | `/api/devices/{id}` | — | `{deleted: true}` |

## IoT ingestion

`POST /api/iot/readings` — header `X-Device-Key: <device key>`, JSON body:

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

Validation: key hash, active device, plant match, soil 0–100, temperature
−40–85, humidity 0–100, light 0–200000, at least one measurement, timestamp ISO
8601 (naive = UTC) not >5 min in the future and not older than 30 days.

| Status | Meaning |
| --- | --- |
| 201 | stored; returns reading, plant status, assessment, alert counts, prediction or `prediction_note` |
| 200 | duplicate (`{duplicate: true, reading}`) — same device + timestamp + values |
| 401 | unknown device or bad key (logged on the device as `last_error`) |
| 403 | device inactive |
| 404 | plant not found for the device |
| 409 | a different reading already exists for that device + timestamp |
| 422 | range / timestamp / plant mismatch validation failure |

## Care, XP & alerts

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/care/activities` | `plant_id?, limit?` | activities newest first |
| POST | `/api/care/activities` | `{plant_id, activity_type, description?}` | XP, level, streak, new achievements, `duplicate` flag (once per task/plant/day) |
| GET | `/api/progress` | — | total XP, level info, streak, stats, achievements with earned flags |
| GET | `/api/alerts` | `open_only` (default true), `limit` | alerts |
| POST | `/api/alerts/{id}/resolve` | — | resolved alert |

`activity_type`: `watering | inspection | alert_review | fertilizing | repotting | pruning | task`.

## Machine learning

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/api/ml/train` | multipart: `file` (CSV), `target_column`, `name?`, `source?`, `license_note?`, `notes?` | `{model, dataset}` |
| POST | `/api/ml/predict` | `{plant_id}` | `{prediction}` (409 no active model, 422 missing features) |
| GET | `/api/ml/models` | — | model metadata (artifact path omitted) |
| GET | `/api/ml/models/active` | — | `{model}` or `{model: null}` |
| GET | `/api/ml/evaluation/{model_id}` | — | metrics, comparison, confusion, features, per-class, dataset |
| GET | `/api/ml/predictions` | `plant_id?, limit?` | stored predictions |
| POST | `/api/ml/models/{model_id}/activate` | — | model |
| DELETE | `/api/ml/models/{model_id}` | — | `{deleted: true}` (artifact removed from disk) |

## RAG assistant

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/rag/status` | — | `embeddings_configured`, `llm_configured`, model names, document/chunk counts |
| GET | `/api/rag/documents` | — | visible documents with `chunk_count` |
| POST | `/api/rag/documents` | multipart: `file` (pdf/txt/md/csv), `title?`, `species?`, `source_url?`, `license_note?` | `{document, chunk_count}` (503 if embeddings not configured) |
| POST | `/api/rag/documents/text` | `{title, content, species?, source_url?, license_note?}` | same |
| DELETE | `/api/rag/documents/{id}` | — | `{deleted: true}` |
| POST | `/api/rag/chat` | `{question, plant_id?, session_id?}` | `{answer, sources, grounded, retrieval_note, session_id, message_id}` or `{unavailable: true, message, ...}` |
| GET | `/api/rag/chat/sessions` | — | recent sessions |
| GET | `/api/rag/chat/sessions/{id}` | — | session + messages |

## Dashboard

`GET /api/dashboard` returns `status` (`awaiting | registered | simulation | live`),
`plants` (with latest reading), `latest_reading`, `threshold`, `readings` (last
30 of the newest plant), `devices`, open `alerts`, recent `activities`, recent
`predictions`, `active_model`, and `progress`.

## Example (PowerShell)

```powershell
$token = "YOUR_SUPABASE_ACCESS_TOKEN"
Invoke-RestMethod -Method Get -Uri "http://localhost:8000/api/dashboard" `
  -Headers @{ Authorization = "Bearer $token" }
```
