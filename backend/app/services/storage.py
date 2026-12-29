"""Supabase Storage uploads for knowledge-base source files."""

import httpx

from app.config import settings


def storage_configured() -> bool:
    return bool(settings.supabase_url and settings.supabase_service_role_key)


def upload_to_storage(path: str, data: bytes, content_type: str = "application/octet-stream") -> str | None:
    """Upload a file to the configured Supabase Storage bucket. Returns the object path or None."""
    if not storage_configured():
        return None
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{settings.supabase_storage_bucket}/{path}"
    headers = {
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
        "apikey": settings.supabase_service_role_key,
        "Content-Type": content_type,
        "x-upsert": "true",
    }
    try:
        response = httpx.post(url, headers=headers, content=data, timeout=60)
    except httpx.HTTPError:
        return None
    return path if response.status_code < 300 else None