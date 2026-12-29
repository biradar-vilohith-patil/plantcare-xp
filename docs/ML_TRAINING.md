# Machine learning

The training pipeline is Python: `backend/app/ml/training.py`. Inference:
`backend/app/ml/inference.py`. CLI wrappers: `ml/training/train.py`,
`ml/evaluation/evaluate.py`.

## Pipeline steps

1. **CSV parsing** — `pandas.read_csv` from the uploaded bytes (max 5 MB, rows
   capped at `ML_MAX_ROWS`, default 20,000).
2. **Column validation** — target must exist; empty feature columns are dropped
   and recorded in `stats`.
3. **Row cleaning** — rows with missing target dropped, exact duplicates removed.
4. **Task detection** — regression when the target is numeric with more than 15
   distinct values or non-integer values; otherwise classification.
5. **Feature/target separation** — `feature_names = all columns except target`
   (the target can never enter the model).
6. **Categorical encoding** — non-numeric columns are stringified and one-hot
   encoded inside the pipeline (`handle_unknown="ignore"` so unseen species do
   not crash inference).
7. **Numeric preprocessing** — median imputation + `StandardScaler` inside the
   pipeline.
8. **Split** — 80/20 `train_test_split`, `random_state=42`, stratified for
   classification. Classes with fewer than two rows are dropped before splitting.
9. **Random Forest** — 200 trees, seed 42 (classifier or regressor).
10. **XGBoost** — 200 trees, depth 4, learning rate 0.08, subsample 0.9,
    `tree_method="hist"`, seed 42.
11. **Evaluation** — both candidates are scored on the same held-out test split.
    Classification: accuracy, macro precision/recall/F1, confusion matrix,
    per-class table. Regression: MAE, RMSE, R².
12. **Selection** — classification: highest macro F1 (accuracy breaks ties);
    regression: lowest RMSE. If one candidate fails, the failure is recorded in
    `comparison_json` and the other is used.
13. **Final fit** — the selected pipeline is refit on all cleaned rows.
14. **Artifact** — saved with `joblib` as
    `ml/artifacts/model_v{version}_{algorithm}_{timestamp}.joblib`. Contents:
    fitted pipeline, algorithm, task type, target column, feature names, numeric
    and categorical feature lists, class labels, version, training timestamp,
    random seed.
15. **Registry** — `datasets` and `ml_models` rows are written; previous active
    model is deactivated; the new model becomes active.

All preprocessing lives inside the scikit-learn `Pipeline`, so the exact same
transformations are applied at inference time.

## Evaluation metrics

- Classification: `accuracy`, `precision_macro`, `recall_macro`, `f1_macro`,
  `support`, `confusion` (rows = actual, columns = predicted), `per_class`.
- Regression: `mae`, `rmse`, `r2`, `support`.

Metrics are always measured on test rows that were not used to fit the
preprocessor or the model. No metrics are fabricated: if training fails, the
API returns a 422 with the reason and nothing is saved.

## Model serving

- `POST /api/ml/train` — multipart form: `file`, `target_column`, `name`,
  `source`, `license_note`, `notes`.
- `POST /api/ml/predict` — `{plant_id}`. Loads the active model's artifact
  (cached by file mtime), builds a feature frame, runs the pipeline, stores the
  prediction in `plant_predictions` with features, confidence (classification),
  class probabilities and trigger.
- `GET /api/ml/models`, `/api/ml/models/active`,
  `/api/ml/evaluation/{model_id}`, `/api/ml/predictions`.

Models are **not** retrained per reading. Ingested readings are scored with the
currently active artifact only.

### Feature mapping for plant predictions

The plant feature builder supplies: `soil_moisture`, `temperature`, `humidity`,
`light_intensity` (latest reading), `species`, `growth_stage`,
`plant_age_days`, `health_status`, `location`, `plant_name` / `name`,
`reading_hour`.

A model's `feature_names` must be a subset of these. If a model expects a
feature that is not available (for example a reading is missing or the CSV used
a column such as `leaf_area`), the API returns 422 listing the missing features
and no prediction is stored.

## Offline training and evaluation

```powershell
# From plantcare-xp/
python ml/training/make_synthetic_dataset.py ml/data/synthetic_plant_health.csv
python ml/training/train.py ml/data/synthetic_plant_health.csv --target health_label --name "Synthetic smoke test"
python ml/evaluation/evaluate.py ml/artifacts/model_v1_random_forest_....joblib ml/data/synthetic_plant_health.csv
```

`make_synthetic_dataset.py` writes **synthetic** rule-generated rows for
smoke-testing only. It is not a horticultural dataset and its metrics say
nothing about real plants. For real training, upload a genuinely labelled CSV
and record its source and licence in the ML Lab (they are stored in `datasets`).

## Where artifacts live

`ARTIFACTS_DIR` (default `../ml/artifacts` relative to `backend/`). In Docker it
is mounted at `/artifacts`. In production mount a persistent volume, or the
registry will point at files that no longer exist and inference will report a
clear "artifact not found" error.
