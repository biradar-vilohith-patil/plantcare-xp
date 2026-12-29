from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.database.models import (
    Achievement,
    CareActivity,
    Plant,
    PlantAlert,
    UserAchievement,
    XPTransaction,
)
from app.schemas.care import CareActivityCreate
from app.schemas.common import to_dict
from app.services.gamification import (
    ACTIVITY_LABELS,
    DAILY_BONUS_XP,
    XP_VALUES,
    compute_streak,
    level_from_xp,
)

router = APIRouter(prefix="/api", tags=["care"])


def _xp_total(db, user_id) -> int:
    value = db.execute(
        select(func.coalesce(func.sum(XPTransaction.xp_earned), 0)).where(XPTransaction.user_id == user_id)
    ).scalar()
    return int(value or 0)


def _garden_stats(db, user_id) -> dict:
    plants = db.execute(select(Plant).where(Plant.user_id == user_id)).scalars().all()
    return {
        "total": len(plants),
        "healthy": sum(1 for plant in plants if plant.health_status == "healthy"),
        "attention": sum(1 for plant in plants if plant.health_status in ("warning", "critical")),
        "unknown": sum(1 for plant in plants if plant.health_status in (None, "unknown")),
    }


def _award_achievements(db, user_id, stats: dict) -> list[dict]:
    achievements = db.execute(select(Achievement).order_by(Achievement.sort_order.asc())).scalars().all()
    earned_ids = {
        row.achievement_id
        for row in db.execute(select(UserAchievement).where(UserAchievement.user_id == user_id)).scalars().all()
    }
    newly: list[dict] = []
    for achievement in achievements:
        if achievement.id in earned_ids:
            continue
        parts = (achievement.criteria or "").split(":", 1)
        if len(parts) != 2:
            continue
        kind, raw_target = parts
        try:
            target = float(raw_target)
        except ValueError:
            continue
        value = {
            "xp": stats.get("total_xp", 0),
            "activities": stats.get("activity_count", 0),
            "plants": stats.get("total", 0),
            "healthy": stats.get("healthy", 0),
            "watering": stats.get("watering_count", 0),
            "streak": stats.get("streak", 0),
            "alerts": stats.get("alert_count", 0),
        }.get(kind)
        if isinstance(value, (int, float)) and value >= target:
            db.add(UserAchievement(user_id=user_id, achievement_id=achievement.id, achievement_name=achievement.name))
            newly.append({"name": achievement.name, "description": achievement.description})
    return newly


@router.get("/care/activities")
def list_activities(
    user: CurrentUser,
    db: DbSession,
    plant_id: UUID | None = None,
    limit: int = Query(default=100, ge=1, le=500),
):
    query = select(CareActivity).where(CareActivity.user_id == user["id"])
    if plant_id:
        query = query.where(CareActivity.plant_id == plant_id)
    rows = db.execute(query.order_by(CareActivity.completed_at.desc()).limit(limit)).scalars().all()
    return [to_dict(row) for row in rows]


@router.post("/care/activities", status_code=201)
def log_activity(payload: CareActivityCreate, user: CurrentUser, db: DbSession):
    plant = db.execute(
        select(Plant).where(Plant.id == payload.plant_id, Plant.user_id == user["id"])
    ).scalars().first()
    if plant is None:
        raise HTTPException(404, "Plant not found")

    day_key = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    dedupe_key = f"{plant.id}:{payload.activity_type}:{day_key}"
    prior = db.execute(
        select(CareActivity).where(CareActivity.user_id == user["id"], CareActivity.dedupe_key == dedupe_key)
    ).scalars().first()
    if prior is not None:
        total_xp = _xp_total(db, user["id"])
        return {
            "duplicate": True,
            "xp_awarded": 0,
            "total_xp": total_xp,
            "level": level_from_xp(total_xp)["level"],
            "new_achievements": [],
            "message": "This care task was already logged for today, so no extra XP was awarded.",
        }

    xp = XP_VALUES.get(payload.activity_type, 0)
    label = ACTIVITY_LABELS.get(payload.activity_type, "Care")
    description = (payload.description or "").strip() or f"{label} logged for {plant.name}"
    activity = CareActivity(
        user_id=user["id"],
        plant_id=plant.id,
        plant_name=plant.name,
        activity_type=payload.activity_type,
        description=description,
        completed_at=datetime.now(timezone.utc),
        xp_awarded=xp,
        dedupe_key=dedupe_key,
    )
    db.add(activity)
    db.flush()
    db.add(
        XPTransaction(
            user_id=user["id"],
            activity_id=activity.id,
            activity_type=payload.activity_type,
            plant_id=plant.id,
            xp_earned=xp,
            reason=f"{label} · {plant.name}",
            dedupe_key=dedupe_key,
        )
    )

    # Daily care bonus: once a day, when every plant in the garden has been cared for.
    day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    plant_ids = set(db.execute(select(Plant.id).where(Plant.user_id == user["id"])).scalars().all())
    cared_today = set(
        db.execute(
            select(CareActivity.plant_id).where(
                CareActivity.user_id == user["id"], CareActivity.completed_at >= day_start
            )
        )
        .scalars()
        .all()
    )
    bonus_xp = 0
    if plant_ids and plant_ids.issubset(cared_today):
        bonus_key = f"daily_bonus:{day_key}"
        prior_bonus = db.execute(
            select(XPTransaction).where(
                XPTransaction.user_id == user["id"], XPTransaction.dedupe_key == bonus_key
            )
        ).scalars().first()
        if prior_bonus is None:
            db.add(
                XPTransaction(
                    user_id=user["id"],
                    activity_id=activity.id,
                    activity_type="task",
                    plant_id=None,
                    xp_earned=DAILY_BONUS_XP,
                    reason=f"Daily care complete · all {len(plant_ids)} plant{'s' if len(plant_ids) != 1 else ''} cared for",
                    dedupe_key=bonus_key,
                )
            )
            bonus_xp = DAILY_BONUS_XP

    db.commit()
    db.refresh(activity)

    total_xp = _xp_total(db, user["id"])
    activities = db.execute(select(CareActivity).where(CareActivity.user_id == user["id"])).scalars().all()
    stats = _garden_stats(db, user["id"])
    alert_count = int(
        db.execute(select(func.count()).select_from(PlantAlert).where(PlantAlert.user_id == user["id"])).scalar() or 0
    )
    streak = compute_streak([row.completed_at for row in activities])
    new_achievements = _award_achievements(
        db,
        user["id"],
        {
            **stats,
            "total_xp": total_xp,
            "activity_count": len(activities),
            "watering_count": sum(1 for row in activities if row.activity_type == "watering"),
            "alert_count": alert_count,
            "streak": streak,
        },
    )
    db.commit()
    return {
        "duplicate": False,
        "activity": to_dict(activity),
        "xp_awarded": xp,
        "bonus_xp": bonus_xp,
        "total_xp": total_xp,
        "level": level_from_xp(total_xp)["level"],
        "streak": streak,
        "new_achievements": new_achievements,
        "message": (
            f"+{xp} XP logged for {plant.name}. Daily care complete: +{bonus_xp} XP bonus."
            if bonus_xp
            else f"+{xp} XP logged for {plant.name}."
        ),
    }


@router.get("/progress")
def get_progress(user: CurrentUser, db: DbSession):
    total_xp = _xp_total(db, user["id"])
    activities = db.execute(select(CareActivity).where(CareActivity.user_id == user["id"])).scalars().all()
    stats = _garden_stats(db, user["id"])
    alert_count = int(
        db.execute(select(func.count()).select_from(PlantAlert).where(PlantAlert.user_id == user["id"])).scalar() or 0
    )
    streak = compute_streak([row.completed_at for row in activities])
    achievements = db.execute(select(Achievement).order_by(Achievement.sort_order.asc())).scalars().all()
    earned = {
        row.achievement_id: row
        for row in db.execute(select(UserAchievement).where(UserAchievement.user_id == user["id"])).scalars().all()
    }
    return {
        "total_xp": total_xp,
        **level_from_xp(total_xp),
        "streak": streak,
        "stats": stats,
        "activity_count": len(activities),
        "watering_count": sum(1 for row in activities if row.activity_type == "watering"),
        "alert_count": alert_count,
        "achievements": [
            {
                **to_dict(achievement),
                "earned": achievement.id in earned,
                "earned_at": earned[achievement.id].earned_at if achievement.id in earned else None,
            }
            for achievement in achievements
        ],
    }


@router.get("/alerts")
def list_alerts(
    user: CurrentUser,
    db: DbSession,
    open_only: bool = Query(default=True),
    limit: int = Query(default=100, ge=1, le=500),
):
    query = select(PlantAlert).where(PlantAlert.user_id == user["id"])
    if open_only:
        query = query.where(PlantAlert.is_resolved.is_(False))
    rows = db.execute(query.order_by(PlantAlert.created_at.desc()).limit(limit)).scalars().all()
    return [to_dict(row) for row in rows]


@router.post("/alerts/{alert_id}/resolve")
def resolve_alert(alert_id: UUID, user: CurrentUser, db: DbSession):
    alert = db.execute(
        select(PlantAlert).where(PlantAlert.id == alert_id, PlantAlert.user_id == user["id"])
    ).scalars().first()
    if alert is None:
        raise HTTPException(404, "Alert not found")
    alert.is_resolved = True
    alert.resolved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(alert)
    return to_dict(alert)