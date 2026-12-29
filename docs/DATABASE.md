# Database

Supabase PostgreSQL with the `pgvector` extension. Canonical schema:
`supabase/migrations/0001_schema.sql`, policies: `0002_rls.sql`, seed:
`supabase/seed.sql`.

## Tables

| Table | Purpose | Owner column |
| --- | --- | --- |
| `profiles` | Display name, email, avatar (created by trigger on sign-up) | `id = auth.users.id` |
| `user_settings` | Garden name, bio, notification/appearance preferences | `user_id` |
| `plant_species` | Reference sensor ranges per species (shared read) | — |
| `plants` | Plant records, self-reported growth stage, latest health status | `user_id` |
| `devices` | ESP32 nodes; `api_key_hash` is SHA-256 of the one-time key | `user_id` |
| `sensor_readings` | Every stored reading (`source`: `device` or `sample`) | `user_id` |
| `plant_health_assessments` | Each assessment with summary, issues JSON, fallback flag | `user_id` |
| `plant_alerts` | Open/resolved alerts, one open alert per plant+type | `user_id` |
| `care_activities` | Care log with daily `dedupe_key` and XP awarded | `user_id` |
| `xp_transactions` | Append-only XP ledger (unique per user + dedupe_key) | `user_id` |
| `achievements` | Milestone definitions (`criteria` like `xp:100`) | — (shared read) |
| `user_achievements` | Earned milestones (unique per user + achievement) | `user_id` |
| `datasets` | Provenance of each uploaded training CSV (hash, rows, stats) | `user_id` |
| `ml_models` | Versioned model metadata, metrics, comparison, artifact path | `user_id` |
| `plant_predictions` | Stored predictions with features, confidence, trigger | `user_id` |
| `knowledge_documents` | RAG documents (`user_id` null = shared seed documents) | nullable |
| `knowledge_chunks` | Chunks with `embedding vector(1536)` | nullable |
| `chat_sessions` | Conversation grouping | `user_id` |
| `chat_messages` | Question, answer, cited sources, grounded flag, retrieval note | `user_id` |

## Relationships

- `plants.user_id → auth.users.id`; all child tables reference `plants.id`
  (`sensor_readings`, `plant_health_assessments`, `plant_alerts`,
  `plant_predictions`, `chat_sessions`, `chat_messages`).
- `devices.plant_id → plants.id` (set null on delete).
- `care_activities.plant_id → plants.id` (set null on delete so history survives).
- `xp_transactions.activity_id → care_activities.id`.
- `user_achievements.achievement_id → achievements.id`.
- `datasets.id ← ml_models.dataset_id`; `ml_models.id ← plant_predictions.model_id`.
- `knowledge_chunks.document_id → knowledge_documents.id` (cascade).
- `chat_messages.session_id → chat_sessions.id` (cascade).

## Constraints and indexes

- Unique: `plant_species.species`, `devices.device_id`, `achievements.name`,
  `ml_models (user_id, version)`, `user_achievements (user_id, achievement_id)`,
  `xp_transactions (user_id, dedupe_key)` (partial), `plant_alerts (plant_id,
  alert_type) where is_resolved = false` (partial), `ml_models (user_id) where
  is_active = true` (partial, one active model).
- Check constraints on enums: growth stage, health status, alert type/severity,
  activity type, source/quality, task type, trigger, message role fields.
- Indexes: readings `(plant_id, recorded_at desc)`, assessments `(plant_id,
  assessed_at desc)`, predictions `(plant_id, created_at desc)`, alerts
  `(user_id, is_resolved)`, activities `(user_id, completed_at desc)`, chunks
  `ivfflat (embedding vector_cosine_ops)`.
- `updated_at` triggers on `profiles`, `user_settings`, `plants`, `devices`,
  `plant_alerts`, `chat_sessions`.

## Row Level Security

Every table has RLS enabled.

- `plants`, `devices`: full CRUD where `user_id = auth.uid()`.
- Server-written tables (`sensor_readings`, `plant_health_assessments`,
  `plant_alerts`, `care_activities`, `datasets`, `ml_models`,
  `plant_predictions`, `chat_sessions`, `chat_messages`, `xp_transactions`,
  `user_achievements`): `SELECT` and `DELETE` where `user_id = auth.uid()`;
  inserts/updates are done by the FastAPI backend with the service-role
  connection, which bypasses RLS.
- `profiles`: select/insert/update where `id = auth.uid()`.
- `user_settings`: select/insert/update/delete where `user_id = auth.uid()`.
- `plant_species`, `achievements`: `SELECT` for everyone; writes via service role.
- `knowledge_documents`, `knowledge_chunks`: `SELECT` where `user_id is null or
  user_id = auth.uid()`; owner can insert/delete their own documents.

## Functions

- `handle_new_user()` — trigger on `auth.users` insert; creates `profiles` and
  `user_settings` rows.
- `match_knowledge_chunks(query_embedding vector(1536), match_count, p_user_id)` —
  cosine similarity search returning title, source, species, content, similarity.
- `set_updated_at()` — generic `updated_at` trigger.

## Applying migrations

**Option A — Supabase CLI**

```powershell
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

**Option B — SQL editor**: paste and run `0001_schema.sql`, `0002_rls.sql`, then
`seed.sql` in that order.

**Option C — Alembic** (same SQL executed through SQLAlchemy):

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
```

The baseline revision runs the two SQL files only if `public.plants` does not
exist yet. Future schema changes: edit models in `app/database/models.py`, run
`alembic revision --autogenerate -m "..."`, and keep `supabase/migrations`
in sync.

## Storage

Create a private bucket named `plantcare-knowledge` (or change
`SUPABASE_STORAGE_BUCKET`). Uploaded RAG source files are stored under
`documents/<user_id>/`. If the bucket is absent, ingestion still works and only
the original file is not archived.
