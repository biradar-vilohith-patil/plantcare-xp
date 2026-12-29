"""Grounded plant-care assistant: plant context + retrieved knowledge → LLM answer."""

from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database.models import ChatMessage, ChatSession, Plant, PlantAlert, PlantPrediction, SensorReading
from app.rag.embeddings import EmbeddingsUnavailable
from app.rag.retriever import retrieve
from app.services.health import assess, latest_reading, threshold_for

SYSTEM_PROMPT = (
    "You are the plant-care assistant inside PlantCare XP, a plant monitoring application. "
    "Answer using the plant context and the retrieved horticulture excerpts you are given. "
    "Ground every claim in those sources or the plant context; never invent sources, citations, "
    "measurements or species facts. When you use an excerpt, name its title in the sentence. "
    "If the excerpts do not cover the question, say so plainly and give only cautious general guidance, "
    "clearly marked as general. Keep three kinds of statement distinct: measured sensor values, "
    "machine-learning predictions, and general care guidance. Never invent a sensor reading. "
    "Be practical and concise: at most 200 words, no markdown headings."
)

TREND_METRICS = (
    ("soil_moisture", "soil moisture", "%"),
    ("temperature", "temperature", "°C"),
    ("humidity", "humidity", "%"),
    ("light_intensity", "light intensity", "lx"),
)


class ChatError(ValueError):
    pass


def plant_context(db: Session, plant: Plant) -> str:
    reading = latest_reading(db, plant.id)
    threshold = threshold_for(db, plant.species)
    assessment = assess(reading, threshold)

    lines = [
        f"Plant: {plant.name} ({plant.species or 'species not recorded'}) in {plant.location or 'an unspecified spot'}.",
        f"Growth stage (owner-reported): {plant.growth_stage}.",
    ]
    if plant.care_notes:
        lines.append(f"Owner notes: {plant.care_notes}")
    if reading is not None:
        lines.append(
            f"Latest reading ({reading.recorded_at}, source: {reading.source}): "
            f"soil moisture {reading.soil_moisture if reading.soil_moisture is not None else 'missing'} %, "
            f"temperature {reading.temperature if reading.temperature is not None else 'missing'} °C, "
            f"humidity {reading.humidity if reading.humidity is not None else 'missing'} %, "
            f"light {reading.light_intensity if reading.light_intensity is not None else 'missing'} lx."
        )
    else:
        lines.append("No sensor reading has been received for this plant.")
    lines.append(f"Health assessment: {assessment['status']}. {assessment['summary']}")
    if threshold:
        lines.append(
            f"Configured ranges for {threshold['species']}: soil moisture {threshold['min_soil_moisture']}–{threshold['max_soil_moisture']} %, "
            f"temperature {threshold['min_temperature']}–{threshold['max_temperature']} °C, "
            f"humidity {threshold['min_humidity']}–{threshold['max_humidity']} %, "
            f"light {threshold['min_light']}–{threshold['max_light']} lx."
        )
    else:
        lines.append("No species ranges are configured for this plant, so general fallback ranges were used.")

    since = datetime.now(timezone.utc) - timedelta(days=7)
    readings = db.execute(
        select(SensorReading)
        .where(SensorReading.plant_id == plant.id, SensorReading.recorded_at >= since)
        .order_by(SensorReading.recorded_at.asc())
    ).scalars().all()
    trend_parts = []
    for key, label, unit in TREND_METRICS:
        values = [getattr(row, key) for row in readings if getattr(row, key) is not None]
        if values:
            trend_parts.append(
                f"{label} avg {sum(values) / len(values):.1f}{unit} "
                f"(min {min(values):.1f}, max {max(values):.1f}, n={len(values)})"
            )
    if trend_parts:
        lines.append("Last 7 days: " + "; ".join(trend_parts) + ".")
    else:
        lines.append("No sensor readings were recorded in the last 7 days.")

    prediction = db.execute(
        select(PlantPrediction)
        .where(PlantPrediction.plant_id == plant.id)
        .order_by(PlantPrediction.created_at.desc())
        .limit(1)
    ).scalars().first()
    if prediction is not None:
        confidence = (
            f", confidence {round((prediction.confidence or 0) * 100)} %" if prediction.confidence is not None else ""
        )
        lines.append(
            f"Latest machine-learning prediction ({prediction.model_name}, target \"{(prediction.detail_json or {}).get('target_column') or 'plant state'}\"): "
            f"{prediction.prediction}{confidence}. This is a model output, not a sensor measurement."
        )
    else:
        lines.append("No machine-learning prediction exists for this plant yet.")

    alerts = db.execute(
        select(PlantAlert).where(PlantAlert.plant_id == plant.id, PlantAlert.is_resolved.is_(False))
    ).scalars().all()
    if alerts:
        lines.append("Open alerts: " + "; ".join(f"{alert.severity} {alert.alert_type}: {alert.message}" for alert in alerts))
    else:
        lines.append("No open alerts for this plant.")
    return "\n".join(lines)


def _unavailable(message: str, retrieval_note: str, session_id) -> dict:
    return {
        "unavailable": True,
        "message": message,
        "sources": [],
        "grounded": False,
        "retrieval_note": retrieval_note,
        "session_id": str(session_id) if session_id else None,
    }


def ask_question(db: Session, user: dict, question: str, plant_id=None, session_id=None) -> dict:
    user_id = UUID(str(user["id"]))

    plant = None
    if plant_id:
        plant = db.execute(select(Plant).where(Plant.id == plant_id, Plant.user_id == user_id)).scalars().first()
        if plant is None:
            raise ChatError("Plant not found for this account.")
    context = plant_context(db, plant) if plant else "No plant selected."

    ranked: list[dict] = []
    if settings.embeddings_configured:
        try:
            ranked = retrieve(db, question, user["id"], k=4)
            retrieval_note = (
                f"{len(ranked)} knowledge excerpt(s) retrieved by pgvector cosine similarity."
                if ranked
                else "No knowledge excerpt passed the similarity threshold, so the answer is not grounded in the knowledge base."
            )
        except EmbeddingsUnavailable as exc:
            retrieval_note = f"Retrieval unavailable: {exc}"
    else:
        retrieval_note = "Embeddings are not configured, so no knowledge excerpts were retrieved."

    knowledge = "\n\n".join(
        f"[{index + 1}] {item.get('doc_title') or 'Knowledge document'}"
        f"{' (' + item['species'] + ')' if item.get('species') else ''}\n{item.get('content', '')}"
        for index, item in enumerate(ranked)
    )[:6000]

    prompt = "\n".join(
        [
            "PLANT CONTEXT",
            context,
            "",
            "RETRIEVED HORTICULTURE EXCERPTS (these are the only knowledge sources you may cite)",
            knowledge or "(no relevant excerpts were retrieved)",
            "",
            f"QUESTION: {question}",
        ]
    )

    if not settings.llm_configured:
        return _unavailable(
            "The language model is not configured on the backend (set LLM_API_KEY, LLM_API_URL and LLM_MODEL). "
            "Plant context and retrieval were prepared, but no answer can be generated yet.",
            retrieval_note,
            session_id,
        )

    try:
        response = httpx.post(
            settings.llm_api_url,
            headers={"Authorization": f"Bearer {settings.llm_api_key}", "Content-Type": "application/json"},
            json={
                "model": settings.llm_model,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.2,
                "max_tokens": 600,
            },
            timeout=90,
        )
    except httpx.HTTPError as exc:
        return _unavailable(f"The language model endpoint could not be reached: {exc}", retrieval_note, session_id)
    if response.status_code >= 400:
        return _unavailable(
            f"The language model returned HTTP {response.status_code}: {response.text[:200]}",
            retrieval_note,
            session_id,
        )
    try:
        answer = (response.json().get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
    except (ValueError, KeyError):
        answer = ""
    if not answer:
        return _unavailable("The language model returned an empty answer.", retrieval_note, session_id)

    session = None
    if session_id:
        session = db.execute(
            select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == user_id)
        ).scalars().first()
    if session is None:
        session = ChatSession(user_id=user_id, plant_id=plant.id if plant else None, title=question[:80])
        db.add(session)
        db.flush()
    else:
        if plant is not None:
            session.plant_id = plant.id
        session.updated_at = datetime.now(timezone.utc)

    sources: list[dict] = []
    for item in ranked:
        entry = {"title": item.get("doc_title") or "Knowledge document", "url": item.get("source_url") or ""}
        if not any(existing["title"] == entry["title"] for existing in sources):
            sources.append(entry)

    message = ChatMessage(
        session_id=session.id,
        user_id=user_id,
        plant_id=plant.id if plant else None,
        plant_name=plant.name if plant else "General question",
        question=question,
        answer=answer,
        sources=sources,
        grounded=bool(ranked),
        retrieval_note=retrieval_note,
    )
    db.add(message)
    db.commit()
    db.refresh(message)

    return {
        "unavailable": False,
        "answer": answer,
        "sources": sources,
        "grounded": bool(ranked),
        "retrieval_note": retrieval_note,
        "session_id": str(session.id),
        "message_id": str(message.id),
    }