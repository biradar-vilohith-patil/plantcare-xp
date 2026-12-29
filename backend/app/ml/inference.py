"""Model artifact loading and inference for plant-level predictions."""

import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database.models import MLModel, PlantPrediction, SensorReading

_cache: dict[str, tuple[float, dict]] = {}
_lock = threading.Lock()


class NoActiveModel(RuntimeError):
    pass


class InferenceError(RuntimeError):
    pass


def artifact_file(artifact_path: str) -> Path:
    path = Path(artifact_path)
    if not path.is_absolute():
        path = settings.artifacts_path / path
    return path


def load_artifact(artifact_path: str) -> dict:
    path = artifact_file(artifact_path)
    if not path.exists():
        raise InferenceError(f"Model artifact '{path.name}' was not found in {path.parent}. Train the model again.")
    mtime = path.stat().st_mtime
    with _lock:
        cached = _cache.get(str(path))
        if cached and cached[0] == mtime:
            return cached[1]
    artifact = joblib.load(path)
    with _lock:
        _cache[str(path)] = (mtime, artifact)
    return artifact


def active_model(db: Session, user_id) -> MLModel | None:
    return db.execute(
        select(MLModel).where(MLModel.user_id == user_id, MLModel.is_active.is_(True))
    ).scalars().first()


def latest_reading(db: Session, plant_id) -> SensorReading | None:
    return db.execute(
        select(SensorReading)
        .where(SensorReading.plant_id == plant_id)
        .order_by(SensorReading.recorded_at.desc())
        .limit(1)
    ).scalars().first()


def plant_features(plant, reading: SensorReading | None) -> dict[str, Any]:
    features: dict[str, Any] = {
        "plant_name": plant.name,
        "name": plant.name,
        "species": plant.species,
        "location": plant.location,
        "growth_stage": plant.growth_stage,
        "health_status": plant.health_status,
    }
    if plant.date_added is not None:
        added = plant.date_added
        if added.tzinfo is None:
            added = added.replace(tzinfo=timezone.utc)
        features["plant_age_days"] = round((datetime.now(timezone.utc) - added).total_seconds() / 86400, 2)
    if reading is not None:
        features.update(
            {
                "soil_moisture": reading.soil_moisture,
                "temperature": reading.temperature,
                "humidity": reading.humidity,
                "light_intensity": reading.light_intensity,
                "reading_hour": reading.recorded_at.hour if reading.recorded_at else None,
            }
        )
    return features


def build_feature_frame(artifact: dict, features: dict) -> pd.DataFrame:
    feature_names = list(artifact.get("feature_names") or [])
    if not feature_names:
        raise InferenceError("The saved model artifact has no feature names.")
    row: dict[str, list] = {}
    missing: list[str] = []
    for name in feature_names:
        value = features.get(name)
        if value is None or (isinstance(value, float) and pd.isna(value)):
            missing.append(name)
        else:
            row[name] = [value]
    if missing:
        raise InferenceError(
            f"This model expects feature(s) that are not available for the plant: {', '.join(missing)}. "
            f"It was trained on: {', '.join(feature_names)}."
        )
    return pd.DataFrame(row, columns=feature_names)


def run_model(artifact: dict, features: dict) -> dict:
    frame = build_feature_frame(artifact, features)
    pipeline = artifact["pipeline"]
    task = artifact["task_type"]
    raw = pipeline.predict(frame)
    if task == "classification":
        index = int(raw[0])
        classes = list(artifact.get("classes") or [])
        label = classes[index] if 0 <= index < len(classes) else str(index)
        confidence = None
        probabilities: dict[str, float] = {}
        if hasattr(pipeline, "predict_proba"):
            try:
                proba = pipeline.predict_proba(frame)[0]
                confidence = float(max(proba))
                probabilities = {
                    (str(classes[i]) if i < len(classes) else str(i)): float(p) for i, p in enumerate(proba)
                }
            except Exception:  # noqa: BLE001 - probabilities are optional detail
                probabilities = {}
        return {"prediction": str(label), "confidence": confidence, "probabilities": probabilities, "value": None}
    value = float(raw[0])
    return {"prediction": f"{value:.4g}", "confidence": None, "probabilities": {}, "value": value}


def predict_for_plant(db: Session, plant, user_id, trigger: str = "manual") -> PlantPrediction:
    model = active_model(db, user_id)
    if model is None:
        raise NoActiveModel(
            "Model not configured: no trained model is active for this account. "
            "Train one offline with ml/training/train.py and register the artifact."
        )
    artifact = load_artifact(model.artifact_path)
    reading = latest_reading(db, plant.id)
    features = plant_features(plant, reading)
    result = run_model(artifact, features)

    record = PlantPrediction(
        user_id=user_id,
        plant_id=plant.id,
        plant_name=plant.name,
        model_id=model.id,
        model_name=f"{model.name} v{model.version}",
        task_type=model.task_type,
        prediction=result["prediction"],
        confidence=result["confidence"],
        detail_json={
            "algorithm": artifact.get("algorithm_label"),
            "target_column": artifact.get("target_column"),
            "probabilities": result["probabilities"],
            "value": result["value"],
        },
        features_json=features,
        trigger=trigger,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record