"""PlantCare XP API — FastAPI application entry point.

Run locally from backend/:
    uvicorn app.main:app --reload
"""

import logging
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import account, care, dashboard, devices, iot, ml, plants, rag
from app.config import settings

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("plantcare.api")

app = FastAPI(
    title="PlantCare XP API",
    version="1.0.0",
    description=(
        "Independent backend for PlantCare XP: plants, IoT readings, health rules, "
        "Python ML inference and the RAG assistant. OpenAPI docs: /docs, schema: /openapi.json"
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Structured one-line access log for every request except health probes."""
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:  # noqa: BLE001 - logged, then re-raised to the exception handler
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        raise
    if request.url.path != "/api/health":
        elapsed_ms = (time.perf_counter() - started) * 1000
        logger.info("%s %s -> %s (%.1f ms)", request.method, request.url.path, response.status_code, elapsed_ms)
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error. Check the backend logs."})


app.include_router(account.router)
app.include_router(plants.router)
app.include_router(devices.router)
app.include_router(iot.router)
app.include_router(care.router)
app.include_router(ml.router)
app.include_router(rag.router)
app.include_router(dashboard.router)


@app.get("/api/health", tags=["health"])
def health():
    return {"status": "ok", "service": "plantcare-xp-api"}