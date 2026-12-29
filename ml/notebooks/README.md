# Notebooks

Optional space for exploratory analysis. The training pipeline that the backend
actually uses lives in `backend/app/ml/training.py`; the CLI wrappers live in
`ml/training/` and `ml/evaluation/`.

Suggested exploration:

- Load a CSV with pandas, inspect class balance and missing values.
- Compare feature distributions per class.
- Plot the confusion matrix returned by `GET /api/ml/evaluation/{model_id}`.
