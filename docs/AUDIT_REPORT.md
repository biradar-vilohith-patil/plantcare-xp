# PlantCareXP — audit and handover report

Scope: everything inside the `plantcare-xp/` folder only. No file outside it was
modified. This report separates **what was checked by running something** from
**what was only read and reasoned about**.

## 1. Independence from any hosted app platform

Grep across `plantcare-xp/` finds no hosted-platform SDK, entity client,
function invoker, CLI config or deployment file. The frontend talks to Supabase
(Auth) and the FastAPI backend; the backend talks to Supabase Postgres and,
optionally, an embedding/LLM provider. `docs/MIGRATION.md` is the only file that
names the previous platform, and only as an import source.

## 2. Directory tree

```
plantcare-xp/
├── README.md  docker-compose.yml  .gitignore
├── frontend/
│   ├── package.json  vite.config.js  postcss.config.js  tailwind.config.js
│   ├── entry.html.template  .env.example
│   └── src/
│       ├── main.jsx  App.jsx  index.css
│       ├── lib/        api.js  auth.jsx  supabase.js  hooks.js  format.js  labels.js
│       ├── components/ Layout.jsx  Hero.jsx  Plant3D.jsx  Reveal.jsx  SensorChart.jsx  ui.jsx
│       └── pages/      Login  Register  ForgotPassword  ResetPassword  Dashboard
│                       Plants  PlantDetail  Sensors  Analytics  Alerts  Health
│                       Growth  Assistant  Achievements  Profile  Settings  Setup
├── backend/
│   ├── requirements.txt  Dockerfile  alembic.ini  .env.example
│   ├── alembic/        env.py  script.py.mako  versions/0001_baseline.py
│   ├── scripts/        ingest_knowledge.py  import_legacy_csv.py
│   └── app/
│       ├── main.py  config.py
│       ├── api/        deps  account  plants  devices  iot  care  dashboard  ml  rag
│       ├── database/   models.py  session.py
│       ├── schemas/    common  account  plants  iot  care  ml  rag
│       ├── services/   health.py  gamification.py  storage.py
│       ├── ml/         training.py  inference.py
│       ├── rag/        embeddings.py  ingest.py  retriever.py  chat.py
│       └── iot/        security.py
├── ml/         data/  notebooks/  training/{make_synthetic_dataset,train}.py  evaluation/evaluate.py  artifacts/
├── iot/        esp32_c3/plantcare_firmware.ino   simulator/simulate_sensor.py
├── supabase/   migrations/{0001_schema,0002_rls,0003_integrity}.sql   seed.sql
├── tests/      conftest.py  test_health_rules.py  test_iot_security.py  test_ml_pipeline.py
├── scripts/    start_backend.bat  start_frontend.bat  start_backend.sh
└── docs/       ARCHITECTURE  DATABASE  API  ML_TRAINING  RAG_SETUP  IOT_SETUP
                LOCAL_SETUP  MIGRATION  TROUBLESHOOTING  AUDIT_REPORT
```

## 3. Implemented

| Area | State |
| --- | --- |
| Auth | Email/password sign-in, sign-up with email verification, resend, Google OAuth, forgot password, reset password, session persistence, route guards |
| Database | 19 tables, FKs, indexes, triggers, RLS on every personal table (`0002_rls.sql`), unique device+timestamp index and lookup indexes (`0003_integrity.sql`), seed species ranges and achievements |
| Plants & sensors | CRUD, species thresholds, 200-reading history, live monitoring, analytics charts, source labels (`device` vs `sample`) |
| Health | Explainable per-species assessment, alert upsert/resolve, stale-data handling, fallback ranges clearly flagged |
| IoT | `POST /api/iot/readings` with hashed device keys, range/timestamp validation, duplicate 200, conflict 409, `X-Simulator` → `source = sample`, device online flag (10 min), `last_error` |
| ML | Offline CSV training (Random Forest vs XGBoost, target excluded from features, joblib artifacts, registry with one active model), inference on manual or reading trigger, explicit "Model not configured" when none is active |
| RAG | Document upload/chunk/embed into pgvector, similarity retrieval, grounded answer with sources, stored chat sessions, clear "unavailable" response when a provider key is missing |
| Gamification | XP, levels, streaks, achievements, daily dedupe and a once-daily +15 XP bonus when every plant is cared for, all awarded server-side |
| Frontend | Daily care dashboard (level XP bar, care instruments, 7-day XP chart, today's care), 3D plant hero that grows with XP and care (procedural + SVG fallback), 15 app pages, botanical design tokens, lazy routes, timeouts and retries in the API client |
| Tooling | pytest suite, sensor simulator, Windows/sh scripts, Docker Compose, ESP32-C3 firmware, full docs set |

## 4. Partial / missing (by design or by dependency)

- **ML training has no user-facing page.** Training is an offline CLI or an
  authenticated API call; the earlier ML Lab page and route were removed.
- **No real labelled dataset ships.** `make_synthetic_dataset.py` produces a
  clearly labelled synthetic CSV for pipeline checks only.
- **No bundled plant model asset.** The hero plant is generated procedurally in
  three.js and changes with XP, health and care; no external GLB is loaded.
- **Email/push notification delivery is not implemented.** Preferences are stored.
- **Firmware is untested on physical hardware** — pins and calibration must be
  confirmed for the specific board and probe.

## 5. Verification actually performed

| Check | Result |
| --- | --- |
| Python syntax (`py_compile`, 50 files) | PASS — 0 failures |
| Frontend bundle graph (`esbuild src/main.jsx --bundle --packages=external`, JSX) | PASS — every relative import resolves, no syntax errors; only expected `import.meta` warnings from the temporary IIFE format |
| `npm install` / `npm run build` (frontend) | **NOT RUN** — package installation is blocked in the build environment |
| `pip install -r backend/requirements.txt` / `python -m pytest tests -q` | **NOT RUN** — package installation is blocked in the build environment |
| FastAPI start, `/api/health`, `/docs` | **NOT RUN** — backend dependencies not installed |
| Supabase migrations, RLS isolation, auth, Google OAuth | **NOT RUN** — no Supabase project or credentials here |
| ML training on synthetic data, inference, RAG chat, IoT ingestion end-to-end | **NOT RUN** — requires the above |
| Dashboard hero visual check | **NOT RUN** — preview is the parent app, not this standalone frontend |

Nothing in the "NOT RUN" rows is claimed to work; it is verified only by code
reading. Run the commands in section 7 to close them.

## 6. Credentials and external services required

| Variable (backend `.env`) | Purpose | Without it |
| --- | --- | --- |
| `DATABASE_URL` | Supabase Postgres URI | Backend refuses to start |
| `SUPABASE_URL` | JWT issuer check | Auth rejects tokens |
| `SUPABASE_JWT_SECRET` | Verify user access tokens | Every API call is 401 |
| `CORS_ORIGINS` | Allowed frontend origin(s) | Browser CORS errors |
| `EMBEDDINGS_API_KEY`, `EMBEDDINGS_API_URL`, `EMBEDDINGS_MODEL` | Chunk embeddings | RAG upload 503; chat says no excerpts |
| `LLM_API_KEY`, `LLM_API_URL`, `LLM_MODEL` | Answer generation | Chat returns `unavailable: true` |
| `ARTIFACTS_DIR` | Trained model storage | Defaults to `ml/artifacts` |

| Variable (frontend `.env`) | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key (public) |
| `VITE_API_BASE_URL` | FastAPI base URL |

Also configure in Supabase: Google provider (client id/secret, redirect URL
`http://localhost:5173`, callback `https://<project>.supabase.co/auth/v1/callback`)
and a private Storage bucket `plantcare-knowledge` for original RAG files.

## 7. Local startup

```bash
cd plantcare-xp
# 1. Database
#    Supabase SQL editor: run supabase/migrations/0001_schema.sql, 0002_rls.sql,
#    0003_integrity.sql, then supabase/seed.sql
# 2. Backend
cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env    # fill in the values from section 6
uvicorn app.main:app --reload --port 8000
# 3. Frontend (new terminal)
cd ../frontend && npm install
cp .env.example .env    # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL
npm run dev             # http://localhost:5173
# 4. Tests
cd .. && python -m pytest tests -q
```

Shortcuts: `scripts/start_backend.bat` / `start_frontend.bat` (Windows),
`scripts/start_backend.sh` (macOS/Linux). Full walkthrough: `docs/LOCAL_SETUP.md`.

## 8. Hardware wiring and calibration

| Sensor | Signal | ESP32-C3 pin | Supply |
| --- | --- | --- | --- |
| Capacitive soil probe | AO | GPIO0 (ADC1_CH0) | 3V3 / GND |
| BME280 (0x76) | SDA / SCL | GPIO4 / GPIO5 | 3V3 / GND |
| BH1750 (0x23) | SDA / SCL | GPIO4 / GPIO5 | 3V3 / GND |

1. Run an I²C scanner to confirm both addresses (some BME280 boards are 0x77).
2. Confirm the soil probe's AO voltage never exceeds 3.3 V (ESP32-C3 ADC limit).
3. Calibrate: read the raw ADC in dry air (`SOIL_DRY_RAW`) and in water
   (`SOIL_WET_RAW`), enter both in the sketch; values in between map to 0–100 %.
4. Set `WIFI_SSID`, `WIFI_PASSWORD`, `API_URL` (computer LAN IP, port 8000),
   `DEVICE_KEY` (shown once at registration), `DEVICE_ID`, `PLANT_ID`.
5. Flash and open the serial monitor at 115200 baud; a reading should appear in
   the app within one `SEND_INTERVAL` (5 minutes).

## 9. Export

The standalone project lives in `plantcare-xp/`. Use the editor's top-bar
three-dot menu → **Export project as ZIP** (or GitHub sync), then extract only
`plantcare-xp/`. No secrets, `node_modules`, virtual environments, caches,
trained artifacts or datasets are committed (see `.gitignore`); `frontend/index.html`
is generated from `entry.html.template` on `npm run dev` / `npm run build`.
