#!/usr/bin/env bash
# PlantCare XP - start the FastAPI backend (macOS / Linux / WSL)
set -euo pipefail
cd "$(dirname "$0")/../backend"

if [ ! -d .venv ]; then
  echo "Creating Python virtual environment..."
  python3 -m venv .venv
fi
# shellcheck disable=SC1091
source .venv/bin/activate
python -m pip install --quiet --upgrade pip
python -m pip install --quiet -r requirements.txt

if [ ! -f .env ]; then
  echo "backend/.env is missing. Copy backend/.env.example to backend/.env and fill in"
  echo "SUPABASE_URL, DATABASE_URL and SUPABASE_JWT_SECRET first."
  exit 1
fi

echo "Starting FastAPI on http://localhost:8000 (docs: http://localhost:8000/docs)"
exec python -m uvicorn app.main:app --reload --port 8000