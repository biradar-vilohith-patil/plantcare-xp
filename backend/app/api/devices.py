import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.database.models import Device, Plant
from app.iot.security import generate_device_id, generate_device_key, hash_device_key
from app.schemas.common import to_dict
from app.schemas.plants import DeviceCreate

router = APIRouter(prefix="/api", tags=["devices"])

# A device is reported online when it has sent an accepted reading in this window.
ONLINE_WINDOW = timedelta(minutes=10)


def device_public(device: Device, plant_name: str | None = None) -> dict:
    data = to_dict(device)
    data.pop("api_key_hash", None)
    data["plant_name"] = plant_name
    last_seen = device.last_seen_at
    if last_seen is not None and last_seen.tzinfo is None:
        last_seen = last_seen.replace(tzinfo=timezone.utc)
    data["is_online"] = bool(
        device.status == "active"
        and last_seen is not None
        and (datetime.now(timezone.utc) - last_seen) <= ONLINE_WINDOW
    )
    return data


@router.get("/devices")
def list_devices(user: CurrentUser, db: DbSession):
    devices = db.execute(select(Device).where(Device.user_id == user["id"]).order_by(Device.created_at.desc())).scalars().all()
    plants = {
        plant.id: plant.name
        for plant in db.execute(select(Plant).where(Plant.user_id == user["id"])).scalars().all()
    }
    return [device_public(device, plants.get(device.plant_id)) for device in devices]


@router.post("/devices", status_code=201)
def create_device(payload: DeviceCreate, user: CurrentUser, db: DbSession):
    plant = db.execute(select(Plant).where(Plant.id == payload.plant_id, Plant.user_id == user["id"])).scalars().first()
    if plant is None:
        raise HTTPException(404, "Plant not found")

    device_id = payload.device_id.strip() if payload.device_id else ""
    device_id = re.sub(r"[^A-Za-z0-9_-]", "_", device_id)
    if not device_id:
        device_id = generate_device_id()
        while db.execute(select(Device.id).where(Device.device_id == device_id)).first():
            device_id = generate_device_id()
    elif db.execute(select(Device.id).where(Device.device_id == device_id)).first():
        raise HTTPException(409, "A device with that device_id already exists.")

    api_key = generate_device_key()
    device = Device(
        user_id=user["id"],
        plant_id=plant.id,
        device_id=device_id,
        device_name=(payload.device_name or "").strip() or f"{plant.name} sensor",
        status="active",
        key_prefix=api_key[:12],
        api_key_hash=hash_device_key(api_key),
    )
    db.add(device)
    db.commit()
    db.refresh(device)
    return {"device": device_public(device, plant.name), "api_key": api_key}


@router.delete("/devices/{device_id}")
def delete_device(device_id: UUID, user: CurrentUser, db: DbSession):
    device = db.execute(select(Device).where(Device.id == device_id, Device.user_id == user["id"])).scalars().first()
    if device is None:
        raise HTTPException(404, "Device not found")
    db.delete(device)
    db.commit()
    return {"deleted": True}