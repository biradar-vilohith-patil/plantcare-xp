from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

GrowthStage = Literal["seedling", "vegetative", "mature", "unknown"]


class PlantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    species: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=120)
    image_url: Optional[str] = Field(default=None, max_length=1000)
    care_notes: Optional[str] = Field(default=None, max_length=2000)
    growth_stage: GrowthStage = "unknown"


class PlantUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    species: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=120)
    image_url: Optional[str] = Field(default=None, max_length=1000)
    care_notes: Optional[str] = Field(default=None, max_length=2000)
    growth_stage: Optional[GrowthStage] = None


class DeviceCreate(BaseModel):
    plant_id: UUID
    device_name: Optional[str] = Field(default=None, max_length=120)
    device_id: Optional[str] = Field(default=None, max_length=64)