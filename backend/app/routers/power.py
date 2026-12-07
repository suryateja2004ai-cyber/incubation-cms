import uuid
from typing import List, Optional, Any
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.database import get_db
from backend.app.models import PowerConsumption

router = APIRouter(prefix="/api/power-consumption", tags=["power"])


class DevicePowerItem(BaseModel):
    device_name: Optional[str] = "Zone Device"
    location_or_zone: Optional[str] = "Incubation Main Hall"
    power_watts: Optional[float] = 0.0
    voltage_volts: Optional[float] = 230.0
    current_amps: Optional[float] = 0.0
    energy_kwh: Optional[float] = 0.0
    status: Optional[str] = "active"


class PowerSyncRequest(BaseModel):
    devices: Optional[List[Any]] = None


@router.get("")
def get_power_consumption(db: Session = Depends(get_db)):
    records = db.query(PowerConsumption).order_by(desc(PowerConsumption.recorded_at)).limit(100).all()
    return {
        "success": True,
        "count": len(records),
        "records": [
            {
                "id": r.id,
                "device_name": r.device_name,
                "location_or_zone": r.location_or_zone,
                "power_watts": float(r.power_watts or 0),
                "voltage_volts": float(r.voltage_volts or 230),
                "current_amps": float(r.current_amps or 0),
                "energy_kwh": float(r.energy_kwh or 0),
                "status": r.status,
                "recorded_at": r.recorded_at.isoformat() if r.recorded_at else None
            }
            for r in records
        ]
    }


@router.post("")
def record_power_consumption(req: PowerSyncRequest, db: Session = Depends(get_db)):
    devices = req.devices or []
    inserted = 0

    for item in devices:
        if not isinstance(item, dict):
            continue
        dev_name = item.get("name") or item.get("device_name") or "Lab Zone"
        zone = item.get("zone") or item.get("location_or_zone") or "Incubation Lab"
        watts = item.get("watts") or item.get("power_watts") or 0.0
        volts = item.get("volts") or item.get("voltage_volts") or 230.0
        amps = item.get("amps") or item.get("current_amps") or 0.0
        kwh = item.get("kwh") or item.get("energy_kwh") or 0.0
        status_val = item.get("status") or "active"

        record = PowerConsumption(
            id=f"PWR-{uuid.uuid4().hex[:10]}",
            device_name=str(dev_name),
            location_or_zone=str(zone),
            power_watts=float(watts),
            voltage_volts=float(volts),
            current_amps=float(amps),
            energy_kwh=float(kwh),
            status=str(status_val)
        )
        db.add(record)
        inserted += 1

    db.commit()
    return {"success": True, "message": f"{inserted} power records synced to local database"}
