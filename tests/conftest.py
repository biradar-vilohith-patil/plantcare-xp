"""Shared test setup.

The backend modules import `app.config` and `app.database.session` at import
time. `session.py` refuses to build an engine without DATABASE_URL, so a
throw-away value is set here. No test in this suite connects to Postgres: the
unit tests cover pure functions (health rules, ML pipeline, device keys,
schemas) and need no database or Supabase credentials.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg2://test:test@localhost:5432/plantcare_test")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-not-used-for-signing-real-tokens")

for path in (str(BACKEND),):
    if path not in sys.path:
        sys.path.insert(0, path)