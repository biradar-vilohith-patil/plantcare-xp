from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import func, select, update

from app.api.deps import CurrentUser, DbSession
from app.config import settings
from app.database.models import Dataset, MLModel, Plant, PlantPrediction
from app.ml.inference import InferenceError, NoActiveModel, artifact_file, predict_for_plant
from app.ml.training import TrainingError, train_and_save
from app.schemas.common import to_dict
from app.schemas.ml import PredictRequest

router = APIRouter(prefix="/api/ml", tags=["ml"])


def _model_public(model: MLModel) -> dict:
    data = to_dict(model)
    data.pop("artifact_path", None)
    return data


def _get_model(db, user, model_id: UUID) -> MLModel:
    model = db.execute(select(MLModel).where(MLModel.id == model_id, MLModel.user_id == user["id"])).scalars().first()
    if model is None:
        raise HTTPException(404, "Model not found")
    return model


@router.post("/train", status_code=201)
def train_model(
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
    target_column: str = Form(...),
    name: str = Form(""),
    source: str = Form(""),
    license_note: str = Form(""),
    notes: str = Form(""),
):
    max_bytes = settings.max_upload_mb * 1024 * 1024
    raw = file.file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(413, f"The CSV is larger than {settings.max_upload_mb} MB.")
    if not raw:
        raise HTTPException(422, "The uploaded CSV is empty.")

    dataset_name = name.strip() or (file.filename or "dataset")
    target_column = target_column.strip()
    if not target_column:
        raise HTTPException(422, "target_column is required.")

    version = int(
        db.execute(select(func.coalesce(func.max(MLModel.version), 0)).where(MLModel.user_id == user["id"])).scalar() or 0
    ) + 1

    try:
        result = train_and_save(
            raw,
            target_column,
            name=dataset_name,
            version=version,
            source=source.strip() or None,
            license_note=license_note.strip() or None,
            notes=notes.strip() or None,
        )
    except TrainingError as exc:
        raise HTTPException(422, str(exc))

    dataset = Dataset(
        user_id=user["id"],
        name=dataset_name,
        source=source.strip() or None,
        license=license_note.strip() or None,
        file_sha256=result["file_sha256"],
        row_count=result["row_count"],
        column_count=result["column_count"],
        columns_json=result["columns"],
        target_column=target_column,
        task_type=result["task_type"],
        stats_json=result["stats"],
        notes=notes.strip() or None,
    )
    db.add(dataset)
    db.flush()

    db.execute(
        update(MLModel).where(MLModel.user_id == user["id"], MLModel.is_active.is_(True)).values(is_active=False)
    )
    model = MLModel(
        user_id=user["id"],
        name=dataset_name,
        version=version,
        algorithm=result["algorithm"],
        algorithm_label=result["algorithm_label"],
        task_type=result["task_type"],
        target_column=target_column,
        feature_names_json=result["feature_names"],
        metrics_json=result["metrics"],
        comparison_json=result["comparison"],
        confusion_json=result["confusion"],
        artifact_path=result["artifact_path"],
        dataset_id=dataset.id,
        dataset_name=dataset_name,
        row_count=result["row_count"],
        trained_at=result["trained_at"],
        is_active=True,
        notes=notes.strip() or None,
    )
    db.add(model)
    db.commit()
    db.refresh(model)
    db.refresh(dataset)
    return {"model": _model_public(model), "dataset": to_dict(dataset)}


@router.get("/models")
def list_models(user: CurrentUser, db: DbSession):
    rows = db.execute(
        select(MLModel).where(MLModel.user_id == user["id"]).order_by(MLModel.created_at.desc())
    ).scalars().all()
    return [_model_public(row) for row in rows]


@router.get("/models/active")
def get_active_model(user: CurrentUser, db: DbSession):
    model = db.execute(
        select(MLModel).where(MLModel.user_id == user["id"], MLModel.is_active.is_(True))
    ).scalars().first()
    return {"model": _model_public(model) if model else None}


@router.get("/evaluation/{model_id}")
def get_evaluation(model_id: UUID, user: CurrentUser, db: DbSession):
    model = _get_model(db, user, model_id)
    dataset = db.get(Dataset, model.dataset_id) if model.dataset_id else None
    metrics = model.metrics_json or {}
    return {
        "model": _model_public(model),
        "metrics": metrics,
        "comparison": model.comparison_json,
        "confusion": model.confusion_json,
        "feature_names": model.feature_names_json,
        "classes": metrics.get("classes"),
        "per_class": metrics.get("per_class"),
        "dataset": (
            {
                "id": str(dataset.id),
                "name": dataset.name,
                "source": dataset.source,
                "license": dataset.license,
                "row_count": dataset.row_count,
                "column_count": dataset.column_count,
                "target_column": dataset.target_column,
                "stats": dataset.stats_json,
            }
            if dataset
            else None
        ),
    }


@router.post("/models/{model_id}/activate")
def activate_model(model_id: UUID, user: CurrentUser, db: DbSession):
    model = _get_model(db, user, model_id)
    db.execute(
        update(MLModel)
        .where(MLModel.user_id == user["id"], MLModel.id != model.id, MLModel.is_active.is_(True))
        .values(is_active=False)
    )
    model.is_active = True
    db.commit()
    db.refresh(model)
    return {"model": _model_public(model)}


@router.delete("/models/{model_id}")
def delete_model(model_id: UUID, user: CurrentUser, db: DbSession):
    model = _get_model(db, user, model_id)
    path: Path = artifact_file(model.artifact_path)
    if path.exists():
        try:
            path.unlink()
        except OSError:
            pass
    db.delete(model)
    db.commit()
    return {"deleted": True}


@router.post("/predict")
def predict(payload: PredictRequest, user: CurrentUser, db: DbSession):
    plant = db.execute(
        select(Plant).where(Plant.id == payload.plant_id, Plant.user_id == user["id"])
    ).scalars().first()
    if plant is None:
        raise HTTPException(404, "Plant not found")
    try:
        record = predict_for_plant(db, plant, user["id"], trigger="manual")
    except NoActiveModel as exc:
        raise HTTPException(409, str(exc))
    except InferenceError as exc:
        raise HTTPException(422, str(exc))
    return {"prediction": to_dict(record)}


@router.get("/predictions")
def list_predictions(
    user: CurrentUser,
    db: DbSession,
    plant_id: UUID | None = None,
    limit: int = Query(default=25, ge=1, le=200),
):
    query = select(PlantPrediction).where(PlantPrediction.user_id == user["id"])
    if plant_id:
        query = query.where(PlantPrediction.plant_id == plant_id)
    rows = db.execute(query.order_by(PlantPrediction.created_at.desc()).limit(limit)).scalars().all()
    return [to_dict(row) for row in rows]