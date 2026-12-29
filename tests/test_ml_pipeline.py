"""ML pipeline tests.

These run the real training code on a SYNTHETIC smoke-test CSV produced by
ml/training/make_synthetic_dataset.py. They prove that preprocessing, candidate
training, model selection, artifact saving and loading work — they say nothing
about real-world accuracy, which requires a real labelled dataset.
"""

import csv
import random
from pathlib import Path

import joblib
import pandas as pd
import pytest

from app.ml.training import TrainingError, prepare_dataset, train_and_save


def make_rows(tmp_path: Path, rows: int = 240) -> bytes:
    rng = random.Random(7)
    path = tmp_path / "synthetic.csv"
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["soil_moisture", "temperature", "humidity", "light_intensity", "species", "health_label"])
        for _ in range(rows):
            soil = round(rng.uniform(15, 80), 1)
            temp = round(rng.uniform(14, 36), 1)
            light = round(rng.uniform(100, 16000))
            species = rng.choice(["Monstera deliciosa", "Aloe vera", "Dracaena trifasciata"])
            label = (
                "dry_stress" if soil < 25
                else "heat_stress" if temp > 30
                else "low_light" if light < 400
                else "overwatered" if soil > 70
                else "healthy"
            )
            writer.writerow([soil, temp, round(rng.uniform(25, 85), 1), light, species, label])
    return path.read_bytes()


def test_target_is_never_a_feature(tmp_path):
    frame = pd.read_csv(pd.io.common.BytesIO(make_rows(tmp_path)))
    prepared = prepare_dataset(frame, "health_label")
    assert "health_label" not in prepared["feature_names"]
    assert "soil_moisture" in prepared["feature_names"]


def test_train_saves_loadable_artifact_and_compares_both_algorithms(tmp_path):
    result = train_and_save(
        make_rows(tmp_path),
        "health_label",
        name="synthetic smoke test",
        version=1,
        artifacts_dir=tmp_path / "artifacts",
    )
    artifact_path = tmp_path / "artifacts" / result["artifact_path"]
    assert artifact_path.exists()

    artifact = joblib.load(artifact_path)
    assert "health_label" not in artifact["feature_names"]
    assert artifact["task_type"] == "classification"
    assert artifact["classes"]
    # Both candidate algorithms were attempted and reported.
    assert set(result["comparison"].keys()) == {"Random Forest", "XGBoost"}
    assert result["algorithm"] in {"random_forest", "xgboost"}
    assert 0.0 <= result["metrics"]["accuracy"] <= 1.0

    # The saved pipeline can score a fresh row end to end.
    row = pd.DataFrame(
        [
            {
                "soil_moisture": 45.0,
                "temperature": 22.0,
                "humidity": 55.0,
                "light_intensity": 3000,
                "species": "Aloe vera",
            }
        ]
    )
    prediction = artifact["pipeline"].predict(row)
    assert len(prediction) == 1


def test_missing_target_column_is_rejected(tmp_path):
    frame = pd.read_csv(pd.io.common.BytesIO(make_rows(tmp_path)))
    with pytest.raises(TrainingError):
        prepare_dataset(frame, "does_not_exist")