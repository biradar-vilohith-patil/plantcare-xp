"""Document text extraction, chunking and ingestion into Supabase pgvector."""

import re
from io import BytesIO
from uuid import UUID

import pandas as pd
from pypdf import PdfReader
from sqlalchemy import text as sql_text
from sqlalchemy.orm import Session

from app.database.models import KnowledgeChunk, KnowledgeDocument
from app.rag.embeddings import embed_texts, vector_literal

SUPPORTED_EXTENSIONS = {"pdf", "txt", "md", "csv"}


class IngestError(ValueError):
    pass


def extract_text(filename: str, data: bytes) -> str:
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension == "pdf":
        try:
            reader = PdfReader(BytesIO(data))
            return "\n\n".join((page.extract_text() or "") for page in reader.pages).strip()
        except Exception as exc:  # noqa: BLE001
            raise IngestError(f"The PDF could not be read: {exc}")
    if extension in {"txt", "md"}:
        return data.decode("utf-8", errors="replace").strip()
    if extension == "csv":
        try:
            frame = pd.read_csv(BytesIO(data))
        except Exception as exc:  # noqa: BLE001
            raise IngestError(f"The CSV could not be read: {exc}")
        lines = []
        for _, row in frame.iterrows():
            parts = [f"{column}: {value}" for column, value in row.items() if pd.notna(value)]
            if parts:
                lines.append(", ".join(parts))
        return "\n".join(lines).strip()
    raise IngestError(f"Unsupported file type '.{extension}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}.")


def chunk_text(text: str, size: int = 900, overlap: int = 120) -> list[str]:
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return []
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + size)
        if end < len(text):
            cut = text.rfind(". ", start + size // 2, end)
            if cut != -1:
                end = cut + 1
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break
        start = max(0, end - overlap)
    return chunks


def _store_chunks(db: Session, document: KnowledgeDocument, chunks: list[str], vectors: list[list[float]]) -> None:
    for index, (chunk, vector) in enumerate(zip(chunks, vectors)):
        row = KnowledgeChunk(
            document_id=document.id,
            user_id=document.user_id,
            doc_title=document.title,
            source_url=document.source_url,
            species=document.species,
            content=chunk,
            chunk_index=index,
        )
        db.add(row)
        db.flush()
        db.execute(
            sql_text("update public.knowledge_chunks set embedding = cast(:vec as vector) where id = :id"),
            {"vec": vector_literal(vector), "id": row.id},
        )


def index_existing_document(db: Session, document: KnowledgeDocument) -> int:
    """Create chunks + embeddings for a document row that has no chunks yet."""
    chunks = chunk_text(document.content or "")
    if not chunks:
        raise IngestError("No text could be extracted from this document.")
    vectors = embed_texts(chunks)
    _store_chunks(db, document, chunks, vectors)
    db.commit()
    return len(chunks)


def ingest_document(
    db: Session,
    *,
    user_id: str | UUID | None,
    title: str,
    content: str,
    species: str | None = None,
    source_url: str | None = None,
    license_note: str | None = None,
    storage_path: str | None = None,
) -> tuple[KnowledgeDocument, int]:
    chunks = chunk_text(content)
    if not chunks:
        raise IngestError("No text could be extracted from this document.")
    vectors = embed_texts(chunks)
    owner_id = UUID(str(user_id)) if user_id else None

    document = KnowledgeDocument(
        user_id=owner_id,
        title=title,
        source_url=source_url,
        species=species,
        content=content,
        storage_path=storage_path,
        license_note=license_note,
    )
    db.add(document)
    db.flush()
    _store_chunks(db, document, chunks, vectors)
    db.commit()
    db.refresh(document)
    return document, len(chunks)