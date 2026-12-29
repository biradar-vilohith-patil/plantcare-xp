from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

ActivityType = Literal["watering", "inspection", "alert_review", "fertilizing", "repotting", "pruning", "task"]


class CareActivityCreate(BaseModel):
    plant_id: UUID
    activity_type: ActivityType
    description: Optional[str] = Field(default=None, max_length=300)