"""Train a model offline from a CSV using the backend pipeline.

Example (from the repository root):
    python ml/training/train.py ml/data/my_dataset.csv --target health_label --name "My dataset"
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.ml.training import TrainingError, train_and_save  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Random Forest and XGBoost on a labelled CSV.")
    parser.add_argument("csv", help="Path to the labelled CSV file")
    parser.add_argument("--target", required=True, help="Column to predict")
    parser.add_argument("--name", default=None, help="Model / dataset name")
    parser.add_argument("--version", type=int, default=1, help="Model version number to record")
    parser.add_argument("--source", default=None, help="Dataset source (for provenance)")
    parser.add_argument("--license", dest="license_note", default=None, help="Dataset licence")
    parser.add_argument("--out", default=None, help="Artifacts directory (defaults to ml/artifacts)")
    args = parser.parse_args()

    csv_bytes = Path(args.csv).read_bytes()
    try:
        result = train_and_save(
            csv_bytes,
            args.target,
            name=args.name or Path(args.csv).stem,
            version=args.version,
            source=args.source,
            license_note=args.license_note,
            artifacts_dir=Path(args.out).resolve() if args.out else None,
        )
    except TrainingError as exc:
        print(f"Training failed: {exc}")
        raise SystemExit(1)

    summary = {key: value for key, value in result.items() if key != "trained_at"}
    summary["trained_at"] = result["trained_at"].isoformat()
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()