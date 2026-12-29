"""pgvector similarity search over knowledge_chunks."""

from sqlalchemy import text as sql_text
from sqlalchemy.orm import Session

from app.config import settings
from app.rag.embeddings import embed_texts, vector_literal

MIN_SIMILARITY = 0.15


def retrieve(db: Session, query: str, user_id: str, k: int = 4) -> list[dict]:
    """Return the most similar knowledge chunks for a query. Empty when embeddings are not configured."""
    if not settings.embeddings_configured:
        return []
    query_vector = embed_texts([query])[0]
    rows = db.execute(
        sql_text(
            "select id, document_id, doc_title, source_url, species, content, similarity "
            "from public.match_knowledge_chunks(cast(:vec as vector), :k, :uid)"
        ),
        {"vec": vector_literal(query_vector), "k": k, "uid": str(user_id)},
    ).mappings().all()
    return [dict(row) for row in rows if (row.get("similarity") or 0) >= MIN_SIMILARITY]