@echo off
REM PlantCare XP - start the React frontend on Windows
setlocal
cd /d "%~dp0..\frontend"

if not exist "node_modules" (
  echo Installing frontend dependencies...
  call npm install
)

if not exist ".env" (
  echo.
  echo frontend\.env is missing. Copy frontend\.env.example to frontend\.env and fill in
  echo VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and VITE_API_BASE_URL first.
  exit /b 1
)

echo Starting Vite on http://localhost:5173
call npm run dev