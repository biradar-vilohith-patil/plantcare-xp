from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class IoTReadingPayload(BaseModel):
    device_id: str = Field(min_length=1, max_length=64)
    plant_id: UUID
    soil_moisture: Optional[float] = None
    temperature: Optional[float] = None
    humidity: Optional[float] = None
    light_intensity: Optional[float] = None
    timestamp: datetime