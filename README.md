# PlantCare XP — independent full-stack application

PlantCare XP monitors plants with ESP32-C3 sensors, scores their health against
species-specific ranges, trains real machine-learning models in Python and
answers plant-care questions with a retrieval-augmented assistant.

This repository is a standalone application. It does not use any hosted app
platform SDK, authentication, database, functions or deployment.

| Layer | Technology |
| --- | --- |
| Frontend | React 19 + Vite, Tailwind CSS, Framer Motion, Recharts, React Router, three.js (procedural 3D plant), `@supabase/supabase-js` (Auth only) |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Database | Supabase PostgreSQL, Supabase Auth, Supabase Storage, pgvector |
| Machine learning | pandas, NumPy, scikit-learn (Random Forest), XGBoost, joblib artifacts |
| IoT | ESP32-C3, Wi-Fi, HTTP POST JSON |
| RAG | PDF/TXT/MD/CSV ingestion, chunking, embeddings, pgvector similarity search, OpenAI-compatible LLM |

## Repository layout

```
plantcare-xp/
  frontend/            React + Vite app (src/, package.json, .env.example)
  backend/             FastAPI app (app/, alembic/, scripts/, requirements.txt, .env.example)
  ml/                  data/, notebooks/, training/, evaluation/, artifacts/
  iot/esp32_c3/        plantcare_firmware.ino
  iot/simulator/       simulate_sensor.py (posts X-Simulator payloads)
  supabase/            migrations/0001_schema.sql, 0002_rls.sql, 0003_integrity.sql, seed.sql
  tests/               pytest suite (health rules, IoT security, ML pipeline)
  scripts/             start_backend / start_frontend (.bat and .sh)
  docs/                ARCHITECTURE, DATABASE, API, ML_TRAINING, RAG_SETUP, IOT_SETUP, LOCAL_SETUP, MIGRATION, TROUBLESHOOTING, AUDIT_REPORT
  docker-compose.yml   local backend + frontend containers
```

## Quick start

1. **Create a Supabase project** and apply `supabase/migrations/0001_schema.sql`,
   `0002_rls.sql` and `supabase/seed.sql` (SQL editor, or `supabase db push`).
2. **Create a Storage bucket** named `plantcare-knowledge` (private) if you want
   original RAG documents stored.
3. **Backend**: copy `backend/.env.example` to `backend/.env`, fill in the Supabase
   keys and `DATABASE_URL`, then:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn app.main:app --reload
   ```

4. **Frontend**: copy `frontend/.env.example` to `frontend/.env`, fill in the
   Supabase URL, anon key and backend URL, then:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

5. Open http://localhost:5173, create an account, add a plant and try a sample
   reading. API docs are at http://localhost:8000/docs.

Step-by-step instructions (including Windows PowerShell, RAG configuration,
model training and deployment) are in [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md).

## What is implemented

- Supabase Auth: email/password sign-in and sign-up with email verification,
  Google sign-in, forgot/reset password, JWT-verified FastAPI routes.
- Dashboard with a daily care loop: a hero 3D plant that grows with XP, follows
  sensor health and droops when care lapses; a level XP counter and progress
  bar; care-today, XP-this-week and 60-day care instruments; a Mon–Sun care XP
  chart; and a one-tap "Today's care" list. Plus live monitoring, analytics
  charts, health, alerts, growth history, achievements, profile and settings pages.
- 19-table PostgreSQL schema with foreign keys, indexes, triggers and row-level
  security (users only see their own rows).
- Plants, species ranges, devices (hashed one-time keys), sensor readings with
  source tracking (`device` / `sample`), explainable health assessments and
  alerts that resolve themselves when conditions clear.
- Python ML pipeline: CSV validation, deduplication, stratified split, fitted
  preprocessing, Random Forest vs XGBoost, full metrics, `.joblib` artifacts,
  model registry with one active model, manual and reading-triggered inference.
- IoT endpoint `POST /api/iot/readings` with token, payload, range and timestamp
  validation, duplicate detection, health evaluation and inference.
- RAG assistant with pgvector retrieval, plant-specific context (readings,
  seven-day trends, ranges, health, latest prediction) and stored conversations.
- XP, levels, streaks and achievements awarded server-side with daily dedupe,
  plus a once-a-day bonus (+15 XP) when every plant in the garden has been
  cared for.
- ESP32-C3 firmware, Docker Compose, Alembic baseline, CSV import scripts and
  the previous-platform-to-Supabase migration mapping (`docs/MIGRATION.md`).

## What needs configuration or hardware

- **Supabase project** — create it and run the migrations; nothing is hosted for you.
- **Embeddings provider** — set `EMBEDDINGS_API_KEY` and run
  `python backend/scripts/ingest_knowledge.py`; until then retrieval returns no
  excerpts and the assistant says so.
- **LLM provider** — set `LLM_API_KEY`, `LLM_API_URL`, `LLM_MODEL` for
  OpenAI-compatible chat completions; until then the assistant reports that no
  answer can be generated.
- **Email / push notifications** — preferences are stored, delivery is not implemented.
- **ESP32-C3 hardware** — the firmware is an example; verify pins, sensor
  addresses and calibrate the soil probe.

## Testing

Automated tests live in `tests/` and need no database:

```bash
cd plantcare-xp
pip install -r backend/requirements.txt pytest
python -m pytest tests -q
```

See `docs/LOCAL_SETUP.md` → “Testing” and `docs/ML_TRAINING.md` for the ML smoke
test. `ml/training/make_synthetic_dataset.py` writes a clearly labelled synthetic
CSV for pipeline checks — it is not a real horticultural dataset.
`docs/AUDIT_REPORT.md` records exactly what was verified and what was not.

## Deployment

- **Backend**: any Python host (Render, Railway, Fly.io, a VM). Run
  `uvicorn app.main:app --host 0.0.0.0 --port 8000` behind HTTPS, mount a
  persistent disk for `ARTIFACTS_DIR`, and set `CORS_ORIGINS` to your frontend
  origin.
- **Frontend**: `npm run build` produces `frontend/dist`; serve it as static files
  and set `VITE_API_BASE_URL` at build time.
- **Database/Auth/Storage**: Supabase cloud.

## Independence

No third-party platform SDK, import, endpoint or configuration file exists
anywhere in this folder. The only backend the app talks to is your own FastAPI
service, and the only data services are Supabase and whatever LLM/embedding
endpoint you configure. `docs/MIGRATION.md` is the only file that mentions the
previous platform, because it documents how to bring exported records over.
