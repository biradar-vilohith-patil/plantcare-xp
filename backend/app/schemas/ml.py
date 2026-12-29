from uuid import UUID

from pydantic import BaseModel


class PredictRequest(BaseModel):
    plant_id: UUID