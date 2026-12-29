# Architecture

```
 ┌────────────────────┐        HTTPS (JSON + JWT)        ┌──────────────────────────┐
 │  React + Vite SPA  │ ───────────────────────────────▶ │  FastAPI backend         │
 │  (frontend/)       │ ◀─────────────────────────────── │  (backend/app)           │
 └─────────┬──────────┘        JSON responses            └──────────┬───────────────┘
           │ Supabase Auth (sign-in, JWT)                           │ SQLAlchemy (service role)
           ▼                                                        ▼
 ┌────────────────────┐                               ┌──────────────────────────────┐
 │  Supabase Auth     │                               │  Supabase PostgreSQL         │
 └────────────────────┘                               │  + pgvector + Storage        │
                                                      └──────────┬───────────────────┘
 ┌────────────────────┐   HTTP POST JSON                        │
 │  ESP32-C3 node     │ ───────────────────────────────▶ /api/iot/readings
 │  (iot/)            │     X-Device-Key header                 │
 └────────────────────┘                                         ▼
                                              ┌─────────────────────────────────────┐
                                              │ health rules → alerts → ML inference│
                                              │ → predictions stored in PostgreSQL  │
                                              └─────────────────────────────────────┘
```

## Components

- **frontend/** — React 19 SPA built with Vite. It talks to Supabase only for
  authentication (`@supabase/supabase-js` sign-in/up/out, session tokens) and
  reads/writes all application data through the FastAPI API using a central
  client (`src/lib/api.js`) that attaches the Supabase access token.
- **backend/** — FastAPI application. Every route except `POST /api/iot/readings`
  and `GET /api/health` requires a valid Supabase JWT. The backend connects to
  PostgreSQL with the service-role connection string and always filters by the
  authenticated user id.
- **ml/** — storage for datasets, artifacts and CLI wrappers around the backend
  training pipeline (`backend/app/ml/training.py`) and evaluation.
- **iot/** — ESP32-C3 firmware (Arduino) that posts readings every 5 minutes.
- **supabase/** — canonical SQL schema, RLS policies and seed data.

## Request flows

### Authentication
1. The browser signs in with Supabase Auth and receives an access token (JWT).
2. The API client sends `Authorization: Bearer <token>` with every request.
3. FastAPI verifies the token signature through the Supabase JWKS endpoint
   (or the legacy HS256 secret if configured) and extracts the user id.
4. Row-level security in PostgreSQL mirrors the same rule (`user_id = auth.uid()`),
   so even direct Supabase client queries cannot cross accounts.

### Sensor reading ingestion
`POST /api/iot/readings` →
device lookup by `device_id` → SHA-256 key check (constant-time) →
plant ownership / device-plant match → range and timestamp validation →
duplicate check (same device + timestamp: identical values → 200 duplicate,
different values → 409) → store reading (`source = device`) →
health assessment (`services/health.py`) → alert upsert/resolve →
ML inference with the active model (`ml/inference.py`) → prediction stored
(`trigger = reading`) → JSON response with assessment, alerts and prediction
(or a clear note when no model exists).

### ML training
`POST /api/ml/train` → CSV bytes → pandas → validation, dedupe, stratified
80/20 split → preprocessing fitted on training rows → Random Forest and
XGBoost trained → metrics on held-out rows → better model refit on all rows →
pipeline + metadata saved as `.joblib` in `ARTIFACTS_DIR` → `datasets` and
`ml_models` rows written, previous active model deactivated.

### Prediction
`POST /api/ml/predict` loads the active model's artifact (cached by file mtime),
builds features from the plant profile and its latest reading, runs the fitted
pipeline, stores the result in `plant_predictions`. Models are never retrained
per reading.

### Assistant
`POST /api/rag/chat` → plant context (latest reading, 7-day trends, species
ranges, health, open alerts, latest prediction) + pgvector top-k chunks →
OpenAI-compatible chat completion → answer with cited titles and a
grounded/not-grounded flag → `chat_sessions` / `chat_messages` rows. If
embeddings or the LLM are not configured the endpoint returns an explicit
"unavailable" message and never fabricates an answer.

## Design decisions

- **One active model per user**, enforced by a partial unique index.
- **Server-side XP**: users can read their own XP and activities but only the
  backend (service role) writes them.
- **Health rules are explainable**: every assessment stores its summary and
  issue list; alerts resolve themselves when the condition clears.
- **Artifacts on disk**: `.joblib` files live in `ARTIFACTS_DIR` (default
  `ml/artifacts`). Mount a persistent volume in production.
- **Embeddings optional**: the app works without them; retrieval and grounded
  answers are enabled once `EMBEDDINGS_API_KEY` (and `LLM_API_KEY`) are set.
