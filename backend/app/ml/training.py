"""Python training pipeline: Random Forest vs XGBoost, saved as a joblib artifact.

The target column is excluded from the feature list by construction (no leakage),
preprocessing is fitted inside the scikit-learn pipeline, and metrics are always
measured on the held-out test split.
"""

import hashlib
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler
from xgboost import XGBClassifier, XGBRegressor

from app.config import settings

RANDOM_STATE = 42
ALGORITHM_LABELS = {"random_forest": "Random Forest", "xgboost": "XGBoost"}


class TrainingError(ValueError):
    pass


def _detect_task(y: pd.Series) -> str:
    if pd.api.types.is_numeric_dtype(y):
        numeric = pd.to_numeric(y, errors="coerce").dropna()
        if numeric.nunique() > 15 or not np.allclose(numeric, numeric.round()):
            return "regression"
    return "classification"


def _build_preprocessor(numeric_features: list[str], categorical_features: list[str]) -> ColumnTransformer:
    transformers = []
    if numeric_features:
        transformers.append(
            (
                "num",
                Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]),
                numeric_features,
            )
        )
    if categorical_features:
        transformers.append(
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]
                ),
                categorical_features,
            )
        )
    return ColumnTransformer(transformers=transformers, remainder="drop")


def _build_estimator(algorithm: str, task: str, n_classes: int | None = None):
    if algorithm == "random_forest":
        if task == "classification":
            return RandomForestClassifier(n_estimators=200, random_state=RANDOM_STATE, n_jobs=-1)
        return RandomForestRegressor(n_estimators=200, random_state=RANDOM_STATE, n_jobs=-1)
    if algorithm == "xgboost":
        common = dict(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.08,
            subsample=0.9,
            colsample_bytree=0.9,
            random_state=RANDOM_STATE,
            n_jobs=2,
            tree_method="hist",
            verbosity=0,
        )
        if task == "classification":
            return XGBClassifier(**common, eval_metric="mlogloss" if (n_classes or 2) > 2 else "logloss")
        return XGBRegressor(**common, eval_metric="rmse")
    raise TrainingError(f"Unknown algorithm '{algorithm}'.")


def _evaluate_classification(y_true, y_pred, classes: list[str]) -> dict:
    labels = list(range(len(classes)))
    per_class = []
    for index, label in enumerate(classes):
        per_class.append(
            {
                "label": label,
                "precision": float(precision_score(y_true, y_pred, labels=[index], average="macro", zero_division=0)),
                "recall": float(recall_score(y_true, y_pred, labels=[index], average="macro", zero_division=0)),
                "f1": float(f1_score(y_true, y_pred, labels=[index], average="macro", zero_division=0)),
                "support": int((y_true == index).sum()),
            }
        )
    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision_macro": float(precision_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
        "support": int(len(y_true)),
        "confusion": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
        "per_class": per_class,
        "classes": classes,
    }


def _evaluate_regression(y_true, y_pred) -> dict:
    mse = mean_squared_error(y_true, y_pred)
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mse)),
        "r2": float(r2_score(y_true, y_pred)) if len(y_true) > 1 else None,
        "support": int(len(y_true)),
    }


def prepare_dataset(df: pd.DataFrame, target_column: str) -> dict:
    min_rows = settings.ml_min_rows
    max_rows = settings.ml_max_rows

    raw_rows = int(len(df))
    df = df.copy()
    df.columns = [str(c).strip() for c in df.columns]
    if target_column not in df.columns:
        raise TrainingError(f"Target column '{target_column}' is not in the CSV. Columns: {', '.join(df.columns)}")

    missing_target = int(df[target_column].isna().sum())
    df = df.dropna(subset=[target_column])
    df = df[df[target_column].astype(str).str.strip() != ""]
    before_dedupe = len(df)
    df = df.drop_duplicates()
    duplicates_removed = int(before_dedupe - len(df))
    capped = False
    if len(df) > max_rows:
        df = df.head(max_rows)
        capped = True

    task = _detect_task(df[target_column])

    feature_names = [c for c in df.columns if c != target_column]
    dropped_empty: list[str] = []
    usable: list[str] = []
    for col in feature_names:
        if df[col].isna().all():
            dropped_empty.append(col)
        else:
            usable.append(col)
    feature_names = usable
    if not feature_names:
        raise TrainingError("The CSV has no usable feature columns besides the target.")

    numeric_features: list[str] = []
    categorical_features: list[str] = []
    for col in feature_names:
        if pd.api.types.is_numeric_dtype(df[col]) and not pd.api.types.is_bool_dtype(df[col]):
            df[col] = pd.to_numeric(df[col], errors="coerce")
            if df[col].isna().all():
                dropped_empty.append(col)
                feature_names.remove(col)
                continue
            numeric_features.append(col)
        else:
            df[col] = df[col].apply(lambda v: np.nan if pd.isna(v) else str(v).strip())
            categorical_features.append(col)
    if not feature_names:
        raise TrainingError("The CSV has no usable feature columns besides the target.")

    classes: list[str] | None = None
    dropped_singletons = 0
    if task == "classification":
        labels = df[target_column].astype(str).str.strip()
        counts = labels.value_counts()
        keep = counts[counts >= 2].index
        dropped_singletons = int((~labels.isin(keep)).sum())
        df = df.loc[labels.isin(keep)].copy()
        labels = labels.loc[df.index]
        if len(df) < min_rows:
            raise TrainingError(f"Need at least {min_rows} valid rows after cleaning; found {len(df)}.")
        if len(keep) < 2:
            raise TrainingError("Classification needs at least two classes with two or more rows each.")
        encoder = LabelEncoder()
        y = pd.Series(encoder.fit_transform(labels), index=df.index)
        classes = [str(c) for c in encoder.classes_]
    else:
        y = pd.to_numeric(df[target_column], errors="coerce")
        keep_mask = y.notna()
        df = df.loc[keep_mask].copy()
        y = y.loc[df.index]
        if len(df) < min_rows:
            raise TrainingError(f"Need at least {min_rows} valid rows after cleaning; found {len(df)}.")

    X = df[feature_names]
    test_size = 0.2
    if task == "classification":
        n_classes = len(classes or [])
        if int(np.floor(len(df) * test_size)) < n_classes:
            raise TrainingError(
                f"Not enough rows ({len(df)}) for a stratified test split across {n_classes} classes."
            )
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=RANDOM_STATE, stratify=y
        )
    else:
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size, random_state=RANDOM_STATE)

    stats = {
        "raw_rows": raw_rows,
        "missing_target_dropped": missing_target,
        "duplicates_removed": duplicates_removed,
        "dropped_singleton_classes": dropped_singletons,
        "dropped_empty_features": dropped_empty,
        "rows_used": int(len(df)),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "row_cap_applied": capped,
    }

    return {
        "task_type": task,
        "target_column": target_column,
        "feature_names": feature_names,
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "classes": classes,
        "X": X,
        "y": y,
        "X_train": X_train,
        "X_test": X_test,
        "y_train": y_train,
        "y_test": y_test,
        "stats": stats,
        "columns": [str(c) for c in df.columns],
        "row_count": int(len(df)),
    }


def train_and_save(
    csv_bytes: bytes,
    target_column: str,
    *,
    name: str,
    version: int,
    source: str | None = None,
    license_note: str | None = None,
    notes: str | None = None,
    artifacts_dir: Path | None = None,
) -> dict:
    try:
        raw_df = pd.read_csv(BytesIO(csv_bytes))
    except Exception as exc:  # noqa: BLE001
        raise TrainingError(f"The file could not be read as CSV: {exc}")

    prepared = prepare_dataset(raw_df, target_column)
    task = prepared["task_type"]
    classes = prepared["classes"]
    n_classes = len(classes or [])
    comparison: dict[str, dict] = {}
    scores: dict[str, float] = {}

    for algorithm in ("random_forest", "xgboost"):
        label = ALGORITHM_LABELS[algorithm]
        try:
            pipeline = Pipeline(
                [
                    (
                        "preprocessor",
                        _build_preprocessor(prepared["numeric_features"], prepared["categorical_features"]),
                    ),
                    ("model", _build_estimator(algorithm, task, n_classes)),
                ]
            )
            pipeline.fit(prepared["X_train"], prepared["y_train"])
            predictions = pipeline.predict(prepared["X_test"])
            if task == "classification":
                metrics = _evaluate_classification(prepared["y_test"], predictions.astype(int), classes or [])
                score = metrics["f1_macro"] + metrics["accuracy"] / 1000.0
            else:
                metrics = _evaluate_regression(prepared["y_test"], predictions.astype(float))
                score = -(metrics["rmse"] if metrics["rmse"] is not None else float("inf"))
            comparison[label] = {"metrics": metrics}
            scores[label] = score
        except Exception as exc:  # noqa: BLE001 - keep the other candidate and report the failure honestly
            comparison[label] = {"metrics": None, "error": str(exc)}

    if not scores:
        raise TrainingError("Neither Random Forest nor XGBoost could be trained on this dataset.")

    best_label = max(scores, key=scores.get)
    best_algorithm = "random_forest" if best_label == ALGORITHM_LABELS["random_forest"] else "xgboost"

    final_pipeline = Pipeline(
        [
            ("preprocessor", _build_preprocessor(prepared["numeric_features"], prepared["categorical_features"])),
            ("model", _build_estimator(best_algorithm, task, n_classes)),
        ]
    )
    final_pipeline.fit(prepared["X"], prepared["y"])

    trained_at = datetime.now(timezone.utc)
    artifact_dir = artifacts_dir or settings.artifacts_path
    artifact_dir.mkdir(parents=True, exist_ok=True)
    filename = f"model_v{version}_{best_algorithm}_{trained_at.strftime('%Y%m%d%H%M%S')}.joblib"
    artifact = {
        "pipeline": final_pipeline,
        "algorithm": best_algorithm,
        "algorithm_label": best_label,
        "task_type": task,
        "target_column": target_column,
        "feature_names": prepared["feature_names"],
        "numeric_features": prepared["numeric_features"],
        "categorical_features": prepared["categorical_features"],
        "classes": classes,
        "version": version,
        "trained_at": trained_at.isoformat(),
        "random_state": RANDOM_STATE,
    }
    joblib.dump(artifact, artifact_dir / filename)

    best_metrics = comparison[best_label]["metrics"]
    return {
        "artifact_path": filename,
        "algorithm": best_algorithm,
        "algorithm_label": best_label,
        "task_type": task,
        "target_column": target_column,
        "feature_names": prepared["feature_names"],
        "classes": classes,
        "metrics": best_metrics,
        "comparison": comparison,
        "confusion": best_metrics.get("confusion") if task == "classification" else None,
        "row_count": prepared["row_count"],
        "column_count": len(prepared["columns"]),
        "columns": prepared["columns"],
        "stats": prepared["stats"],
        "file_sha256": hashlib.sha256(csv_bytes).hexdigest(),
        "trained_at": trained_at,
    }