"""XP, levels, streaks and activity vocabulary (server-side rules only)."""

from datetime import datetime, timedelta, timezone

XP_VALUES = {
    "watering": 10,
    "inspection": 8,
    "alert_review": 5,
    "fertilizing": 12,
    "repotting": 15,
    "pruning": 6,
    "task": 8,
}

ACTIVITY_LABELS = {
    "watering": "Watered",
    "inspection": "Inspected plant",
    "alert_review": "Reviewed an alert",
    "fertilizing": "Fertilised",
    "repotting": "Repotted",
    "pruning": "Pruned",
    "task": "Completed a care task",
}

LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200]

# Bonus XP awarded once per day when every plant in the garden has been cared for.
DAILY_BONUS_XP = 15


def level_from_xp(xp: int = 0) -> dict:
    safe = max(0, int(xp or 0))
    level = 1
    for index, threshold in enumerate(LEVEL_THRESHOLDS):
        if safe >= threshold:
            level = index + 1
    floor = LEVEL_THRESHOLDS[level - 1] if level - 1 < len(LEVEL_THRESHOLDS) else 0
    nxt = LEVEL_THRESHOLDS[level] if level < len(LEVEL_THRESHOLDS) else None
    progress = min(100, round(((safe - floor) / (nxt - floor)) * 100)) if nxt else 100
    return {
        "level": level,
        "floor": floor,
        "next": nxt,
        "progress": progress,
        "to_next": max(0, nxt - safe) if nxt else 0,
    }


def compute_streak(completed_ats) -> int:
    """Distinct-day streak ending today or yesterday, from completed care activities."""
    days = set()
    for value in completed_ats:
        if value is None:
            continue
        if isinstance(value, str):
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        days.add(value.astimezone(timezone.utc).date())
    if not days:
        return 0
    today = datetime.now(timezone.utc).date()
    cursor = today
    if cursor not in days:
        cursor = today - timedelta(days=1)
        if cursor not in days:
            return 0
    streak = 0
    for _ in range(400):
        if cursor not in days:
            break
        streak += 1
        cursor -= timedelta(days=1)
    return streak