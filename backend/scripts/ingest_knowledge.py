"""Create chunks + embeddings for knowledge_documents that have none yet.

Run from backend/ after applying supabase/seed.sql and configuring EMBEDDINGS_API_KEY:
    python scripts/ingest_knowledge.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, select  # noqa: E402

from app.config import settings  # noqa: E402
from app.database.models import KnowledgeChunk, KnowledgeDocument  # noqa: E402
from app.database.session import SessionLocal  # noqa: E402
from app.rag.embeddings import EmbeddingsUnavailable  # noqa: E402
from app.rag.ingest import IngestError, index_existing_document  # noqa: E402


def main() -> None:
    if not settings.embeddings_configured:
        print("Embeddings are not configured. Set EMBEDDINGS_API_KEY (and EMBEDDINGS_MODEL / EMBEDDINGS_API_URL) in backend/.env first.")
        raise SystemExit(1)

    db = SessionLocal()
    try:
        counts = dict(
            db.execute(
                select(KnowledgeChunk.document_id, func.count()).group_by(KnowledgeChunk.document_id)
            ).all()
        )
        documents = db.execute(select(KnowledgeDocument).order_by(KnowledgeDocument.created_at.asc())).scalars().all()
        pending = [doc for doc in documents if not counts.get(doc.id)]
        if not pending:
            print(f"All {len(documents)} knowledge document(s) already have chunks.")
            return
        for document in pending:
            if not (document.content or "").strip():
                print(f"skip  {document.title} (no text content)")
                continue
            try:
                chunk_count = index_existing_document(db, document)
            except (IngestError, EmbeddingsUnavailable) as exc:
                print(f"error {document.title}: {exc}")
                continue
            print(f"ok    {document.title}: {chunk_count} chunk(s)")
    finally:
        db.close()


if __name__ == "__main__":
    main()