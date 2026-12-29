# Local setup (Windows PowerShell and macOS/Linux)

## Prerequisites

- Node.js 20+ and npm
- Python 3.11 or 3.12
- A Supabase project (free tier is enough)
- Optional: Docker Desktop (for the Compose path)

## 1. Supabase project

1. Create a project at supabase.com and note **Project URL**, **anon key** and
   **service_role key** (Project Settings → API), plus the **database connection
   string** (Database → Connection string → URI; use the session pooler on port
   5432 for a local backend).
2. Apply the SQL in order: `supabase/migrations/0001_schema.sql`,
   `supabase/migrations/0002_rls.sql`, `supabase/seed.sql` (SQL editor, or
   `supabase link --project-ref <ref>` then `supabase db push`).
3. Create a private Storage bucket named `plantcare-knowledge` (optional, for
   archiving RAG source files).
4. Authentication → Providers → Email: enabled. If “Confirm email” is on, users
   confirm before signing in (the login page tells them). Add
   `http://localhost:5173` to Authentication → URL Configuration → Site URL /
   Redirect URLs.

## 2. Backend

```powershell
cd plantcare-xp\backend
Copy-Item .env.example .env
notepad .env
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

macOS/Linux:

```bash
cd plantcare-xp/backend
cp .env.example .env
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Check: http://localhost:8000/api/health → `{"status":"ok",...}` and
http://localhost:8000/docs for the interactive API.

`.env` essentials: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `CORS_ORIGINS=http://localhost:5173`.
Optional: `EMBEDDINGS_API_KEY` / `LLM_API_KEY` (see `RAG_SETUP.md`).

If PowerShell blocks activation: `Set-ExecutionPolicy -Scope Process Bypass`.

## 3. Frontend

```powershell
cd plantcare-xp\frontend
Copy-Item .env.example .env
notepad .env
npm install
npm run dev
```

Open http://localhost:5173 (the entry `index.html` is generated from
`entry.html.template` by the Vite config on startup and kept out of the repo, so
a parent Vite project's entry scan never crawls this folder), create an account,
add a plant, then use “Simulate reading” on the plant page or register a device
in Setup & Docs.

## 4. Seed the knowledge base (optional, needs embeddings key)

```powershell
cd plantcare-xp\backend
.\.venv\Scripts\Activate.ps1
python scripts/ingest_knowledge.py
```

## 5. Docker Compose

Fill `backend/.env` and `frontend/.env` first, then from `plantcare-xp/`:

```powershell
docker compose up --build
```

Backend → http://localhost:8000, frontend → http://localhost:5173. Supabase
stays in the cloud; the backend container mounts `./ml/artifacts` at `/artifacts`.

## 6. Testing

### Automated tests

```powershell
cd plantcare-xp
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt pytest
python -m pytest tests -q
```

The suite covers health rules, device-key verification, IoT payload validation
and the ML pipeline on synthetic data. No database or Supabase credentials are
needed.

### Backend smoke test

```powershell
Invoke-RestMethod http://localhost:8000/api/health
```

### End-to-end manual test

1. Sign up / sign in (or use Google sign-in once the provider is configured).
2. **My Plants → Add plant** (species “Monstera deliciosa”).
3. Plant page → **Simulate reading** → health status and alerts appear.
4. **Live Monitoring** shows the reading; **Analytics** charts it; **Plant Health**
   lists alerts; **Alerts** lets you resolve them.
5. Sensor simulator (no hardware needed):
   `python iot\simulator\simulate_sensor.py --api-url http://localhost:8000 --device-id plantcare_001 --plant-id <PLANT_UUID> --device-key pcxp_... --profile dry --count 3`
   → readings stored with `source = sample`, dashboard shows “Simulation mode”.
6. ML (offline script / API, no user-facing page):
   - smoke-test CSV:
     `python ml\training\make_synthetic_dataset.py ml\data\synthetic_plant_health.csv`
   - train through `POST /api/ml/train` (multipart CSV, `target_column=health_label`)
     or `python ml\training\train.py ...`, then activate the model.
   - `POST /api/ml/predict` for the plant → prediction stored and listed; without an
     active model the response says “Model not configured”.
7. **AI Plant Assistant**: with keys configured, ask “Does my plant need
   watering?” → answer with sources and a grounded badge; messages are stored.
8. **IoT Device Setup → Add a device** → POST the sample payload (see
   `IOT_SETUP.md`) or run the simulator → reading stored, health updated,
   prediction stored.

### ML CLI smoke test

```powershell
cd plantcare-xp
python ml\training\make_synthetic_dataset.py ml\data\synthetic_plant_health.csv
python ml\training\train.py ml\data\synthetic_plant_health.csv --target health_label --name "Synthetic smoke test"
```

The synthetic CSV is rule-generated for pipeline checks only — never report its
metrics as real plant-health performance.

## 7. Deployment notes

- **Backend**: `uvicorn app.main:app --host 0.0.0.0 --port 8000` behind HTTPS,
  persistent disk for `ARTIFACTS_DIR`, `CORS_ORIGINS` set to the frontend origin.
- **Frontend**: `npm run build` → serve `dist/` statically. Set
  `VITE_API_BASE_URL` to the public backend URL at build time.
- **Supabase**: cloud project; nothing else to deploy.

## Troubleshooting

See [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) for the full list (Supabase keys,
401s, RLS, Google OAuth, CORS, IoT rejections, ML “Model not configured”, RAG
providers, 3D/WebGL fallback, ports).
