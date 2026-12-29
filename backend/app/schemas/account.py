from typing import Literal, Optional

from pydantic import BaseModel, Field


class MeUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    avatar_url: Optional[str] = Field(default=None, max_length=1000)
    garden_name: Optional[str] = Field(default=None, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=500)
    notify_alerts: Optional[bool] = None
    notify_email: Optional[bool] = None
    weekly_summary: Optional[bool] = None
    appearance: Optional[Literal["light", "system"]] = None
    units: Optional[Literal["metric", "imperial"]] = None