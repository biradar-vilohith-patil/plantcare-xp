from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import func, or_, select

from app.api.deps import CurrentUser, DbSession
from app.config import settings
from app.database.models import ChatMessage, ChatSession, KnowledgeChunk, KnowledgeDocument
from app.rag.chat import ChatError, ask_question
from app.rag.embeddings import EmbeddingsUnavailable
from app.rag.ingest import IngestError, extract_text, ingest_document
from app.schemas.common import to_dict
from app.schemas.rag import ChatRequest, TextDocumentCreate
from app.services.storage import storage_configured, upload_to_storage

router = APIRouter(prefix="/api/rag", tags=["rag"])


def _visible_documents_filter(user):
    return or_(KnowledgeDocument.user_id.is_(None), KnowledgeDocument.user_id == user["id"])


@router.get("/status")
def rag_status(user: CurrentUser, db: DbSession):
    document_count = db.execute(
        select(func.count()).select_from(KnowledgeDocument).where(_visible_documents_filter(user))
    ).scalar() or 0
    chunk_count = db.execute(
        select(func.count())
        .select_from(KnowledgeChunk)
        .where(or_(KnowledgeChunk.user_id.is_(None), KnowledgeChunk.user_id == user["id"]))
    ).scalar() or 0
    return {
        "embeddings_configured": settings.embeddings_configured,
        "llm_configured": settings.llm_configured,
        "embeddings_model": settings.embeddings_model if settings.embeddings_configured else None,
        "llm_model": settings.llm_model if settings.llm_configured else None,
        "document_count": int(document_count),
        "chunk_count": int(chunk_count),
    }


@router.get("/documents")
def list_documents(user: CurrentUser, db: DbSession):
    rows = db.execute(
        select(KnowledgeDocument, func.count(KnowledgeChunk.id))
        .outerjoin(KnowledgeChunk, KnowledgeChunk.document_id == KnowledgeDocument.id)
        .where(_visible_documents_filter(user))
        .group_by(KnowledgeDocument.id)
        .order_by(KnowledgeDocument.created_at.desc())
    ).all()
    result = []
    for document, count in rows:
        data = to_dict(document)
        data.pop("content", None)
        data["chunk_count"] = int(count)
        data["is_shared"] = document.user_id is None
        result.append(data)
    return result


@router.post("/documents", status_code=201)
def upload_document(
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
    title: str = Form(""),
    species: str = Form(""),
    source_url: str = Form(""),
    license_note: str = Form(""),
):
    if not settings.embeddings_configured:
        raise HTTPException(
            503,
            "Embeddings are not configured on the backend (set EMBEDDINGS_API_KEY). No document was ingested.",
        )
    max_bytes = settings.max_upload_mb * 1024 * 1024
    raw = file.file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(413, f"The file is larger than {settings.max_upload_mb} MB.")
    filename = file.filename or "document.txt"
    try:
        text = extract_text(filename, raw)
    except IngestError as exc:
        raise HTTPException(422, str(exc))

    storage_path = None
    if storage_configured():
        storage_path = upload_to_storage(
            f"documents/{user['id']}/{uuid4().hex}_{filename}",
            raw,
            file.content_type or "application/octet-stream",
        )

    try:
        document, chunk_count = ingest_document(
            db,
            user_id=user["id"],
            title=title.strip() or filename,
            content=text,
            species=species.strip() or None,
            source_url=source_url.strip() or None,
            license_note=license_note.strip() or None,
            storage_path=storage_path,
        )
    except EmbeddingsUnavailable as exc:
        raise HTTPException(503, str(exc))
    except IngestError as exc:
        raise HTTPException(422, str(exc))

    data = to_dict(document)
    data.pop("content", None)
    data["chunk_count"] = chunk_count
    data["is_shared"] = False
    return {"document": data, "chunk_count": chunk_count}


@router.post("/documents/text", status_code=201)
def create_text_document(payload: TextDocumentCreate, user: CurrentUser, db: DbSession):
    if not settings.embeddings_configured:
        raise HTTPException(
            503,
            "Embeddings are not configured on the backend (set EMBEDDINGS_API_KEY). No document was ingested.",
        )
    try:
        document, chunk_count = ingest_document(
            db,
            user_id=user["id"],
            title=payload.title.strip(),
            content=payload.content,
            species=(payload.species or "").strip() or None,
            source_url=(payload.source_url or "").strip() or None,
            license_note=(payload.license_note or "").strip() or None,
        )
    except EmbeddingsUnavailable as exc:
        raise HTTPException(503, str(exc))
    except IngestError as exc:
        raise HTTPException(422, str(exc))
    data = to_dict(document)
    data.pop("content", None)
    data["chunk_count"] = chunk_count
    data["is_shared"] = False
    return {"document": data, "chunk_count": chunk_count}


@router.delete("/documents/{document_id}")
def delete_document(document_id: UUID, user: CurrentUser, db: DbSession):
    document = db.execute(
        select(KnowledgeDocument).where(
            KnowledgeDocument.id == document_id, KnowledgeDocument.user_id == user["id"]
        )
    ).scalars().first()
    if document is None:
        raise HTTPException(404, "Document not found")
    db.delete(document)
    db.commit()
    return {"deleted": True}


@router.post("/chat")
def chat(payload: ChatRequest, user: CurrentUser, db: DbSession):
    try:
        return ask_question(
            db,
            user,
            payload.question.strip(),
            plant_id=payload.plant_id,
            session_id=payload.session_id,
        )
    except ChatError as exc:
        raise HTTPException(400, str(exc))


@router.get("/chat/sessions")
def list_sessions(user: CurrentUser, db: DbSession):
    sessions = db.execute(
        select(ChatSession).where(ChatSession.user_id == user["id"]).order_by(ChatSession.updated_at.desc()).limit(30)
    ).scalars().all()
    result = []
    for session in sessions:
        last = db.execute(
            select(ChatMessage).where(ChatMessage.session_id == session.id).order_by(ChatMessage.created_at.desc()).limit(1)
        ).scalars().first()
        count = db.execute(
            select(func.count()).select_from(ChatMessage).where(ChatMessage.session_id == session.id)
        ).scalar() or 0
        result.append({**to_dict(session), "message_count": int(count), "last_question": last.question if last else None})
    return result


@router.get("/chat/sessions/{session_id}")
def get_session(session_id: UUID, user: CurrentUser, db: DbSession):
    session = db.execute(
        select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == user["id"])
    ).scalars().first()
    if session is None:
        raise HTTPException(404, "Session not found")
    messages = db.execute(
        select(ChatMessage).where(ChatMessage.session_id == session.id).order_by(ChatMessage.created_at.asc())
    ).scalars().all()
    return {"session": to_dict(session), "messages": [to_dict(message) for message in messages]}