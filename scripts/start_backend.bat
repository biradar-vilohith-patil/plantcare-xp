@echo off
REM PlantCare XP - start the FastAPI backend on Windows
setlocal
cd /d "%~dp0..\backend"

if not exist ".venv" (
  echo Creating Python virtual environment...
  python -m venv .venv
)
call .venv\Scripts\activate.bat

echo Installing backend requirements...
python -m pip install --quiet --upgrade pip
python -m pip install --quiet -r requirements.txt

if not exist ".env" (
  echo.
  echo backend\.env is missing. Copy backend\.env.example to backend\.env and fill in
  echo SUPABASE_URL, DATABASE_URL and SUPABASE_JWT_SECRET first.
  exit /b 1
)

echo Starting FastAPI on http://localhost:8000  (docs: http://localhost:8000/docs)
python -m uvicorn app.main:app --reload --port 8000