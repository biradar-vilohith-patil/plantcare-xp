"""Evaluate a saved .joblib artifact against a labelled CSV.

    python ml/evaluation/evaluate.py ml/artifacts/model_v1_random_forest_....joblib ml/data/test.csv
"""

import argparse
import json
import sys
from pathlib import Path

import joblib
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.ml.training import _evaluate_classification, _evaluate_regression  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate a saved model artifact on a labelled CSV.")
    parser.add_argument("artifact")
    parser.add_argument("csv")
    parser.add_argument("--target", default=None, help="Target column (defaults to the one stored in the artifact)")
    args = parser.parse_args()

    artifact = joblib.load(args.artifact)
    target = args.target or artifact["target_column"]
    frame = pd.read_csv(args.csv).dropna(subset=[target])
    frame.columns = [str(c).strip() for c in frame.columns]
    if target not in frame.columns:
        raise SystemExit(f"Target column '{target}' is missing from {args.csv}")

    features = artifact["feature_names"]
    missing = [name for name in features if name not in frame.columns]
    if missing:
        raise SystemExit(f"The CSV is missing feature column(s) the model needs: {', '.join(missing)}")

    predictions = artifact["pipeline"].predict(frame[features])
    if artifact["task_type"] == "classification":
        classes = [str(c) for c in artifact["classes"]]
        label_to_index = {label: index for index, label in enumerate(classes)}
        y_true = frame[target].astype(str).str.strip().map(label_to_index)
        valid = y_true.notna()
        metrics = _evaluate_classification(
            y_true[valid].astype(int).to_numpy(),
            predictions[valid.to_numpy()].astype(int),
            classes,
        )
    else:
        y_true = pd.to_numeric(frame[target], errors="coerce")
        valid = y_true.notna()
        metrics = _evaluate_regression(y_true[valid].to_numpy(dtype=float), predictions[valid.to_numpy()].astype(float))
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()