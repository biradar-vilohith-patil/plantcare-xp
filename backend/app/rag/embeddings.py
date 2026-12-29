"""OpenAI-compatible embedding client. Any compatible endpoint can be configured."""

import httpx

from app.config import settings


class EmbeddingsUnavailable(RuntimeError):
    pass


def vector_literal(values) -> str:
    return "[" + ",".join(f"{float(v):.8f}" for v in values) + "]"


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not settings.embeddings_configured:
        raise EmbeddingsUnavailable(
            "Embeddings are not configured. Set EMBEDDINGS_API_KEY (and EMBEDDINGS_API_URL / EMBEDDINGS_MODEL) in backend/.env."
        )
    if not texts:
        return []

    vectors: list[list[float]] = []
    for start in range(0, len(texts), 64):
        batch = texts[start : start + 64]
        try:
            response = httpx.post(
                settings.embeddings_api_url,
                headers={
                    "Authorization": f"Bearer {settings.embeddings_api_key}",
                    "Content-Type": "application/json",
                },
                json={"model": settings.embeddings_model, "input": batch},
                timeout=90,
            )
        except httpx.HTTPError as exc:
            raise EmbeddingsUnavailable(f"The embeddings endpoint could not be reached: {exc}")
        if response.status_code >= 400:
            raise EmbeddingsUnavailable(
                f"The embeddings endpoint returned HTTP {response.status_code}: {response.text[:200]}"
            )
        data = response.json().get("data") or []
        if len(data) != len(batch):
            raise EmbeddingsUnavailable("The embeddings endpoint returned an unexpected number of vectors.")
        for item in sorted(data, key=lambda entry: entry.get("index", 0)):
            vectors.append([float(x) for x in item["embedding"]])

    for vector in vectors:
        if len(vector) != settings.embeddings_dimensions:
            raise EmbeddingsUnavailable(
                f"Embedding dimension {len(vector)} does not match EMBEDDINGS_DIMENSIONS={settings.embeddings_dimensions}. "
                "Update the env value and the vector(1536) column in supabase/migrations/0001_schema.sql to match your model."
            )
    return vectors