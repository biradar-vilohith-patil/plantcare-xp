"""baseline schema from supabase/migrations

Revision ID: 0001_baseline
Revises:
Create Date: 2026-01-01 00:00:00
"""

from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"


def _run_sql(filename: str) -> None:
    sql = (MIGRATIONS_DIR / filename).read_text(encoding="utf-8")
    op.execute(sa.text(sql))


def upgrade() -> None:
    bind = op.get_bind()
    already_applied = bind.execute(sa.text("select to_regclass('public.plants') is not null")).scalar()
    if already_applied:
        return
    _run_sql("0001_schema.sql")
    _run_sql("0002_rls.sql")


def downgrade() -> None:
    raise NotImplementedError("Restore the Supabase project from a backup to roll back the baseline migration.")