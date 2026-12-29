# Troubleshooting

Every symptom below is something you can check yourself. Start with the backend
log (the terminal running `uvicorn`) and the browser console — the API returns
`{"detail": "..."}` with a readable reason for every rejected request.

## "Could not resolve dependency" / npm install fails

- Use Node 20 or newer (`node -v`). The frontend uses React 19 and Vite 6.
- Delete `node_modules` and `package-lock.json` only if the lockfile is corrupt;
  otherwise run `npm ci` for an exact install.
- Corporate proxies: `npm config set registry https://registry.npmjs.org/`.

## Frontend shows "Supabase is not configured"

`frontend/.env` is missing or empty. Create it from `frontend/.env.example`:

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
VITE_API_BASE_URL=http://localhost:8000
```

Vite only reads `.env` files at startup: restart `npm run dev` after editing.

## Every API call returns 401

- The FastAPI service verifies the Supabase access token with
  `SUPABASE_JWT_SECRET` (Project Settings → API → JWT Secret). If the secret in
  `backend/.env` does not belong to the same Supabase project as the frontend
  URL, every token is rejected.
- If the token has expired, sign out and sign in again.
- With the new Supabase "publishable/secret" keys instead of legacy JWT keys,
  the project still exposes the JWT secret under Settings → API → JWT Settings.

## Sign-in succeeds but data is empty or you see permission errors

Row-level security is working. `supabase/migrations/0002_rls.sql` must have been
applied, and every row must carry `owner_id` (or `user_id`). If you imported
rows by hand in the SQL editor without `owner_id`, RLS hides them: set
`owner_id = '<your auth.users id>'` on those rows.

Check the policy in the Supabase SQL editor:

```sql
select tablename, policyname, cmd from pg_policies where schemaname = 'public';
```

## Google sign-in redirects to an error page

In Supabase → Authentication → Providers → Google, enable the provider with a
Google Cloud OAuth client. In Google Cloud Console add the authorised redirect
URI that Supabase shows (`https://<project>.supabase.co/auth/v1/callback`). In
Supabase → Authentication → URL Configuration add `http://localhost:5173` to the
Site URL / redirect allow-list. On the frontend, `signInWithOAuth` redirects to
`/login` afterwards.

## Registration: "email not confirmed" or no email arrives

Supabase sends the confirmation email through its built-in SMTP service, which
is rate-limited and only delivers to project members. Configure a custom SMTP
provider under Authentication → Emails, or turn "Confirm email" off for local
testing. The register page shows a "resend" button after sign-up.

## CORS error in the browser

Add your frontend origin to `CORS_ORIGINS` in `backend/.env`
(`http://localhost:5173`, comma separated) and restart uvicorn. The origin must
match exactly, including scheme and port.

## Backend starts but says `DATABASE_URL is not set`

Copy `backend/.env.example` to `backend/.env` and paste the Supabase connection
string (Project Settings → Database → Connection string → URI). Use the session
pooler URI on port 5432 or 6543 with `?sslmode=require`. The app refuses to start
without it rather than guessing a database.

## `psycopg2` build failure on Windows

`psycopg2-binary` ships wheels for Windows and macOS; if pip tries to build from
source you are on an unsupported Python version. Use Python 3.11 or 3.12.

## Alembic vs SQL migrations

The canonical schema is `supabase/migrations/*.sql`. The Alembic baseline
(`backend/alembic/versions/0001_baseline.py`) exists for teams that prefer
Alembic on a plain Postgres; do not run both against the same database.

## IoT endpoint rejects readings

| Response | Cause | Fix |
| --- | --- | --- |
| 401 | `X-Device-Key` does not match the stored hash | Register a new device and re-flash |
| 403 | device marked inactive | Create a new device |
| 404 | `plant_id` is not the plant the device was registered for | Use the device's own plant id |
| 409 | a different reading already exists for that device + timestamp | Send a new timestamp |
| 422 | out of range, timestamp in the future or older than 30 days, or no measurement | Check `last_error` on the device in Setup |

- **No reading appears and the device is offline**: the board's NTP sync failed.
  Allow UDP 123 or set the clock before sending.
- **Readings are zero or stuck**: the capacitive probe needs calibration — see
  `docs/IOT_SETUP.md` §4.
- **The board cannot reach the backend**: use the computer's LAN IP, run uvicorn
  with `--host 0.0.0.0`, and open port 8000 in the firewall. ESP32-C3 supports
  2.4 GHz Wi-Fi only.
- **Simulator readings show as "sample"**: that is intentional. The Python
  simulator sends `X-Simulator: true`, so the backend stores `source = sample`
  and the UI labels them; only a physical device produces `source = device`.

## ML: "Model not configured" / 409

No active model exists for your account. Train one: open the ML training page
(not linked in the main navigation) or call `POST /api/ml/train` with a CSV,
then `POST /api/ml/models/{id}/activate`. Prediction features come from the
plant and its latest reading; if the model expects a column that is not
available (for example a leaf-colour measurement), prediction returns 422 and
says which feature is missing. That is expected — the model is not fed invented
values.

Training needs at least ~30 rows and both classes for classification. The
synthetic smoke dataset is for pipeline checks only and is clearly labelled.

## RAG: the assistant says it is unavailable

`GET /api/rag/status` reports what is configured:

- `embeddings_configured: false` → set `EMBEDDINGS_API_KEY` and
  `EMBEDDINGS_API_URL` / `EMBEDDINGS_MODEL`, then run
  `python backend/scripts/ingest_knowledge.py`. Without embeddings, uploads
  return 503 and chat answers say no excerpts were retrieved.
- `llm_configured: false` → set `LLM_API_KEY`, `LLM_API_URL` (OpenAI-compatible
  `/v1/chat/completions`) and `LLM_MODEL`. Chat returns `unavailable: true` with
  a message instead of an invented answer.

## 3D plant does not render

The hero builds its plant with plain three.js (WebGL). If the browser has WebGL
disabled (some remote desktops, headless browsers), the renderer fails and an
SVG plant illustration of the same growth stage is shown instead — the rest of
the app is unaffected. The plant's size, leaf count and colour come from your
XP and the selected plant's health and care log, so it looks small at the start
and fuller as you keep caring for your plants.

## Port already in use

`uvicorn` defaults to 8000 and Vite to 5173. Stop the other process, or run
`uvicorn app.main:app --port 8001` and set `VITE_API_BASE_URL` accordingly.

## Tests fail to import `app`

Run pytest from the `plantcare-xp/` folder (`python -m pytest tests -q`), not
from inside `backend/` or `tests/`. `tests/conftest.py` adds `backend/` to the
import path and sets dummy Supabase/database environment variables; no test
connects to a database.
