import random
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.database.models import (
    CareActivity,
    Device,
    Plant,
    PlantAlert,
    PlantHealthAssessment,
    PlantPrediction,
    PlantSpecies,
    SensorReading,
)
from app.ml.inference import InferenceError, NoActiveModel, predict_for_plant
from app.schemas.common import to_dict
from app.schemas.plants import PlantCreate, PlantUpdate
from app.services.health import (
    FALLBACK_THRESHOLD,
    evaluate_and_persist,
    latest_reading,
    latest_readings_by_plant,
    species_to_threshold,
    threshold_for,
)

router = APIRouter(prefix="/api", tags=["plants"])


def _get_plant(db, user, plant_id: UUID) -> Plant:
    plant = db.execute(select(Plant).where(Plant.id == plant_id, Plant.user_id == user["id"])).scalars().first()
    if plant is None:
        raise HTTPException(404, "Plant not found")
    return plant


@router.get("/species")
def list_species(db: DbSession):
    rows = db.execute(select(PlantSpecies).order_by(PlantSpecies.common_name.asc())).scalars().all()
    return [species_to_threshold(row) for row in rows]


@router.get("/plants")
def list_plants(user: CurrentUser, db: DbSession):
    plants = db.execute(select(Plant).where(Plant.user_id == user["id"]).order_by(Plant.created_at.desc())).scalars().all()
    latest = latest_readings_by_plant(db, user["id"])
    open_counts = dict(
        db.execute(
            select(PlantAlert.plant_id, func.count())
            .where(PlantAlert.user_id == user["id"], PlantAlert.is_resolved.is_(False))
            .group_by(PlantAlert.plant_id)
        ).all()
    )
    return [
        {
            **to_dict(plant),
            "latest_reading": to_dict(latest[plant.id]) if plant.id in latest else None,
            "open_alerts": int(open_counts.get(plant.id, 0)),
        }
        for plant in plants
    ]


@router.post("/plants", status_code=201)
def create_plant(payload: PlantCreate, user: CurrentUser, db: DbSession):
    plant = Plant(
        user_id=user["id"],
        name=payload.name.strip(),
        species=(payload.species or "").strip() or None,
        location=(payload.location or "").strip() or None,
        image_url=(payload.image_url or "").strip() or None,
        care_notes=(payload.care_notes or "").strip() or None,
        growth_stage=payload.growth_stage,
        health_status="unknown",
        date_added=datetime.now(timezone.utc),
    )
    db.add(plant)
    db.commit()
    db.refresh(plant)
    return to_dict(plant)


@router.get("/plants/{plant_id}")
def get_plant(plant_id: UUID, user: CurrentUser, db: DbSession):
    plant = _get_plant(db, user, plant_id)
    reading = latest_reading(db, plant.id)
    threshold = threshold_for(db, plant.species)

    def rows(query):
        return [to_dict(row) for row in db.execute(query).scalars().all()]

    return {
        "plant": to_dict(plant),
        "latest_reading": to_dict(reading) if reading else None,
        "threshold": threshold,
        "readings": rows(
            select(SensorReading).where(SensorReading.plant_id == plant.id).order_by(SensorReading.recorded_at.desc()).limit(200)
        ),
        "alerts": rows(
            select(PlantAlert).where(PlantAlert.plant_id == plant.id).order_by(PlantAlert.created_at.desc()).limit(50)
        ),
        "activities": rows(
            select(CareActivity).where(CareActivity.plant_id == plant.id).order_by(CareActivity.completed_at.desc()).limit(30)
        ),
        "assessments": rows(
            select(PlantHealthAssessment)
            .where(PlantHealthAssessment.plant_id == plant.id)
            .order_by(PlantHealthAssessment.assessed_at.desc())
            .limit(20)
        ),
        "predictions": rows(
            select(PlantPrediction).where(PlantPrediction.plant_id == plant.id).order_by(PlantPrediction.created_at.desc()).limit(10)
        ),
        "devices": [
            {key: value for key, value in to_dict(device).items() if key != "api_key_hash"}
            for device in db.execute(select(Device).where(Device.plant_id == plant.id)).scalars().all()
        ],
    }


@router.patch("/plants/{plant_id}")
def update_plant(plant_id: UUID, payload: PlantUpdate, user: CurrentUser, db: DbSession):
    plant = _get_plant(db, user, plant_id)
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        if field in ("species", "location", "image_url", "care_notes") and isinstance(value, str):
            value = value.strip() or None
        setattr(plant, field, value)
    db.commit()
    db.refresh(plant)
    return to_dict(plant)


@router.delete("/plants/{plant_id}")
def delete_plant(plant_id: UUID, user: CurrentUser, db: DbSession):
    plant = _get_plant(db, user, plant_id)
    db.delete(plant)
    db.commit()
    return {"deleted": True}


@router.post("/plants/{plant_id}/evaluate")
def evaluate_plant(plant_id: UUID, user: CurrentUser, db: DbSession):
    plant = _get_plant(db, user, plant_id)
    outcome = evaluate_and_persist(db, plant, user["id"])
    return {
        "plant": to_dict(plant),
        "assessment": outcome["assessment"],
        "alerts_created": len(outcome["created"]),
        "alerts_resolved": len(outcome["resolved"]),
    }


@router.post("/plants/{plant_id}/simulate-reading", status_code=201)
def simulate_reading(plant_id: UUID, user: CurrentUser, db: DbSession):
    plant = _get_plant(db, user, plant_id)
    threshold = threshold_for(db, plant.species) or FALLBACK_THRESHOLD

    reading = SensorReading(
        user_id=user["id"],
        plant_id=plant.id,
        device_id="simulated_device",
        soil_moisture=round(random.uniform(threshold["min_soil_moisture"], threshold["max_soil_moisture"]), 1),
        temperature=round(random.uniform(threshold["min_temperature"], threshold["max_temperature"]), 1),
        humidity=round(random.uniform(threshold["min_humidity"], threshold["max_humidity"]), 1),
        light_intensity=round(random.uniform(threshold["min_light"], threshold["max_light"])),
        recorded_at=datetime.now(timezone.utc),
        source="sample",
        quality="ok",
        missing_fields="",
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)

    outcome = evaluate_and_persist(db, plant, user["id"])
    prediction = None
    prediction_note = None
    try:
        prediction = to_dict(predict_for_plant(db, plant, user["id"], trigger="reading"))
    except NoActiveModel as exc:
        prediction_note = str(exc)
    except InferenceError as exc:
        prediction_note = f"Prediction unavailable: {exc}"

    return {
        "reading": to_dict(reading),
        "assessment": outcome["assessment"],
        "prediction": prediction,
        "prediction_note": prediction_note,
        "note": "Sample reading generated in-app for development. It is stored with source = sample and never presented as a device measurement.",
    }


@router.get("/plants/{plant_id}/readings")
def plant_readings(plant_id: UUID, user: CurrentUser, db: DbSession, days: int = Query(default=30, ge=1, le=365)):
    plant = _get_plant(db, user, plant_id)
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = db.execute(
        select(SensorReading)
        .where(SensorReading.plant_id == plant.id, SensorReading.recorded_at >= since)
        .order_by(SensorReading.recorded_at.asc())
    ).scalars().all()
    return [to_dict(row) for row in rows]