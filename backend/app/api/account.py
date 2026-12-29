from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.database.models import Profile, UserSettings
from app.schemas.account import MeUpdate
from app.schemas.common import to_dict

router = APIRouter(prefix="/api", tags=["account"])


def _profile_and_settings(db, user):
    profile = db.get(Profile, user["id"])
    if profile is None:
        profile = Profile(id=user["id"], email=user.get("email"))
        db.add(profile)
    settings_row = db.execute(select(UserSettings).where(UserSettings.user_id == user["id"])).scalars().first()
    if settings_row is None:
        settings_row = UserSettings(user_id=user["id"])
        db.add(settings_row)
    db.commit()
    db.refresh(profile)
    db.refresh(settings_row)
    return profile, settings_row


def _payload(user, profile, settings_row):
    return {
        "user": {"id": str(user["id"]), "email": user.get("email")},
        "profile": to_dict(profile),
        "settings": to_dict(settings_row),
    }


@router.get("/me")
def get_me(user: CurrentUser, db: DbSession):
    profile, settings_row = _profile_and_settings(db, user)
    return _payload(user, profile, settings_row)


@router.patch("/me")
def update_me(payload: MeUpdate, user: CurrentUser, db: DbSession):
    profile, settings_row = _profile_and_settings(db, user)
    data = payload.model_dump(exclude_unset=True)
    for field in ("full_name", "avatar_url"):
        if field in data:
            setattr(profile, field, data[field])
    for field in ("garden_name", "bio", "notify_alerts", "notify_email", "weekly_summary", "appearance", "units"):
        if field in data:
            setattr(settings_row, field, data[field])
    db.commit()
    db.refresh(profile)
    db.refresh(settings_row)
    return _payload(user, profile, settings_row)