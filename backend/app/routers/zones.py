# backend/app/routers/zones.py
# Read-only Smart Lab 3x3 Camera Zones (Lights & Fans On/Off) Monitoring API
# Strictly restricted to Primary Admin ('admin') and Substitute Admin ('substitute_admin') ONLY.

import json
import os
import time
import urllib.request
import urllib.error
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Password
from ..security import decode_access_token

router = APIRouter(prefix="/api/zones", tags=["Smart Lab 3x3 Zone Monitoring"])

ALLOWED_ZONE_ROLES = {"admin", "substitute_admin"}

# Optional in-memory push telemetry cache (used when external vision script posts directly to Port 8000)
_PUSHED_TELEMETRY: Dict[str, Any] = {
    "updated_at": 0.0,
    "data": None,
}

DEFAULT_ZONES_META: List[Dict[str, Any]] = [
    {"id": "Z1", "row": 0, "col": 0, "name": "Workstation Area 1", "device_type": "physical", "physical_pin": 22, "light_id": "L1", "fan_id": "F1"},
    {"id": "Z2", "row": 0, "col": 1, "name": "Workstation Area 2", "device_type": "simulated", "physical_pin": None, "light_id": "L2", "fan_id": "F2"},
    {"id": "Z3", "row": 0, "col": 2, "name": "Equipment Bench 1", "device_type": "physical", "physical_pin": 23, "light_id": "L3", "fan_id": "F3"},
    {"id": "Z4", "row": 1, "col": 0, "name": "Component Storage", "device_type": "simulated", "physical_pin": None, "light_id": "L4", "fan_id": "F4"},
    {"id": "Z5", "row": 1, "col": 1, "name": "Central Assembly Lab", "device_type": "simulated", "physical_pin": None, "light_id": "L5", "fan_id": "F5"},
    {"id": "Z6", "row": 1, "col": 2, "name": "Testing & QA Station", "device_type": "simulated", "physical_pin": None, "light_id": "L6", "fan_id": "F6"},
    {"id": "Z7", "row": 2, "col": 0, "name": "Soldering Bay", "device_type": "simulated", "physical_pin": None, "light_id": "L7", "fan_id": "F7"},
    {"id": "Z8", "row": 2, "col": 1, "name": "Inspection Area", "device_type": "simulated", "physical_pin": None, "light_id": "L8", "fan_id": "F8"},
    {"id": "Z9", "row": 2, "col": 2, "name": "Lab Entry & Exit", "device_type": "physical", "physical_pin": 23, "light_id": "L9", "fan_id": "F9"},
]


def _load_zones_metadata() -> Dict[str, Dict[str, Any]]:
    """Loads Z1-Z9 labels and GPIO mappings from hardware/config/zones.json with safe defaults."""
    meta_map: Dict[str, Dict[str, Any]] = {z["id"]: dict(z) for z in DEFAULT_ZONES_META}
    repo_root = Path(__file__).resolve().parents[3]
    cfg_path = repo_root / "hardware" / "config" / "zones.json"
    if cfg_path.is_file():
        try:
            with open(cfg_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            for item in data.get("zones", []):
                zid = str(item.get("id", "")).upper()
                if zid in meta_map:
                    apps = item.get("appliances") or {}
                    light_info = apps.get("light") or {}
                    fan_info = apps.get("fan") or {}
                    gpio_pin = light_info.get("gpio")
                    meta_map[zid]["name"] = item.get("name", meta_map[zid]["name"])
                    meta_map[zid]["row"] = item.get("row", meta_map[zid]["row"])
                    meta_map[zid]["col"] = item.get("col", meta_map[zid]["col"])
                    meta_map[zid]["light_id"] = light_info.get("id", meta_map[zid]["light_id"])
                    meta_map[zid]["fan_id"] = fan_info.get("id", meta_map[zid]["fan_id"])
                    if gpio_pin is not None:
                        meta_map[zid]["device_type"] = "physical"
                        meta_map[zid]["physical_pin"] = gpio_pin
        except Exception:
            pass
    return meta_map


def _authorize_admin_or_subadmin(
    authorization: Optional[str] = Header(None, alias="Authorization"),
    token: Optional[str] = Query(None),
    db: Session = Depends(get_db),
) -> Password:
    """Strictly allows ONLY Admin ('admin') and Substitute Admin ('substitute_admin') users."""
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif token:
        raw_token = token.strip()

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Zone camera monitoring is restricted to Admin and Sub-Admin.",
        )

    payload = decode_access_token(raw_token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    roll_number = payload.get("sub") or payload.get("roll_number")
    user = db.query(Password).filter(Password.roll_number == str(roll_number or "").strip()).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found.",
        )

    role = (user.role or "").strip().lower()
    if role not in ALLOWED_ZONE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. 3x3 Camera Zone & Lights/Fans monitoring is strictly restricted to Admin and Sub-Admin logins.",
        )
    return user


def _fetch_json_fast(url: str, timeout: float = 0.35) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    return None


def _normalize_on_off(val: Any) -> str:
    if isinstance(val, bool):
        return "ON" if val else "OFF"
    if isinstance(val, str):
        return "ON" if val.strip().upper() in ("ON", "TRUE", "1", "ACTIVE") else "OFF"
    if isinstance(val, (int, float)):
        return "ON" if val > 0 else "OFF"
    return "OFF"


@router.get("/live")
def get_live_3x3_zone_status(
    _admin_user: Password = Depends(_authorize_admin_or_subadmin),
):
    """
    Returns read-only real-time 3x3 zone occupancy + Light (ON/OFF) + Fan (ON/OFF) telemetry.
    Polls hardware Flask backend (:5000) or CV controller telemetry (:8002) if running;
    otherwise returns clean standby Z1-Z9 zone states without blocking.
    """
    meta_map = _load_zones_metadata()

    # Build baseline 9 zones
    zones_out: Dict[str, Dict[str, Any]] = {}
    for zid in [f"Z{i}" for i in range(1, 10)]:
        m = meta_map[zid]
        zones_out[zid] = {
            "id": zid,
            "name": m["name"],
            "row": m["row"],
            "col": m["col"],
            "occupied": False,
            "occupant_count": 0,
            "light_state": "OFF",
            "fan_state": "OFF",
            "fan_speed": 0,
            "mode": "AUTO",
            "vacancy_timer_active": False,
            "vacancy_remaining_seconds": 0.0,
            "device_type": m["device_type"],
            "physical_pin": m["physical_pin"],
            "light_id": m["light_id"],
            "fan_id": m["fan_id"],
        }

    camera_info: Dict[str, Any] = {
        "online": False,
        "fps": 0.0,
        "stream_url": "/api/zones/cctv-stream",
    }
    esp32_info: Dict[str, Any] = {
        "online": False,
        "port": "AUTO",
        "relay1": "OFF",
        "relay2": "OFF",
    }
    people_count = 0
    hardware_connected = False
    source = "standby"

    # 1. Check Smart Lab Hardware Backend (:5000)
    lab_status = _fetch_json_fast("http://127.0.0.1:5000/api/lab/status", timeout=0.35)
    if isinstance(lab_status, dict) and "zones" in lab_status:
        hardware_connected = True
        source = "smart_lab_5000"
        cam = lab_status.get("camera") or {}
        camera_info["online"] = bool(cam.get("online", False))
        camera_info["fps"] = float(cam.get("fps") or 0.0)
        people_count = int(lab_status.get("people_count") or 0)
        if isinstance(lab_status.get("esp32"), dict):
            esp32_info.update(lab_status["esp32"])

        lab_zones = lab_status.get("zones") or {}
        zones_api = _fetch_json_fast("http://127.0.0.1:5000/api/zones", timeout=0.3)
        zones_detail_map: Dict[str, Dict[str, Any]] = {}
        if isinstance(zones_api, dict) and isinstance(zones_api.get("zones"), list):
            for zitem in zones_api["zones"]:
                zid = str(zitem.get("zone_id") or zitem.get("id") or "").upper()
                if zid:
                    zones_detail_map[zid] = zitem

        for zid in [f"Z{i}" for i in range(1, 10)]:
            lz = lab_zones.get(zid) or {}
            dz = zones_detail_map.get(zid) or {}
            occupied = bool(lz.get("occupied", dz.get("occupied", False)))
            light_st = _normalize_on_off(
                dz.get("light_state") if "light_state" in dz else lz.get("state", "OFF")
            )
            fan_st = _normalize_on_off(
                dz.get("fan_state")
                if "fan_state" in dz
                else ("ON" if occupied and light_st == "ON" else "OFF")
            )
            zones_out[zid].update({
                "occupied": occupied,
                "occupant_count": int(lz.get("occupant_count") or dz.get("occupant_count") or (1 if occupied else 0)),
                "light_state": light_st,
                "fan_state": fan_st,
                "fan_speed": int(dz.get("fan_speed") or (70 if fan_st == "ON" else 0)),
                "mode": str(lz.get("mode") or dz.get("mode") or "AUTO"),
                "vacancy_timer_active": bool(lz.get("vacancy_timer_active", False)),
                "vacancy_remaining_seconds": float(lz.get("vacancy_remaining_seconds") or 0.0),
            })

    # 2. Else check local CV Zone Telemetry (:8002)
    if not hardware_connected:
        telem = _fetch_json_fast("http://127.0.0.1:8002/api/zone-telemetry", timeout=0.35)
        if isinstance(telem, dict) and isinstance(telem.get("zones"), dict):
            hardware_connected = True
            source = "zone_telemetry_8002"
            camera_info["online"] = bool(telem.get("camera_online", False))
            camera_info["fps"] = float(telem.get("fps") or 0.0)
            people_count = len(telem.get("persons") or [])
            tzones = telem.get("zones") or {}
            for zid in [f"Z{i}" for i in range(1, 10)]:
                tz = tzones.get(zid) or {}
                occs = tz.get("occupants") or []
                occupied = len(occs) > 0
                light_st = _normalize_on_off(tz.get("light_requested") or ("ON" if occupied else "OFF"))
                fan_st = _normalize_on_off(tz.get("fan_requested") or ("ON" if occupied else "OFF"))
                vac_rem = float(tz.get("vacancy_remaining") or 0.0)
                zones_out[zid].update({
                    "occupied": occupied,
                    "occupant_count": len(occs),
                    "light_state": light_st,
                    "fan_state": fan_st,
                    "fan_speed": 70 if fan_st == "ON" else 0,
                    "mode": str(tz.get("light_mode") or "AUTO").upper(),
                    "vacancy_timer_active": vac_rem > 0 and not occupied,
                    "vacancy_remaining_seconds": round(vac_rem, 1),
                })

    # 3. Else check recent pushed telemetry (within last 15 seconds)
    if not hardware_connected and _PUSHED_TELEMETRY.get("data") and (time.time() - _PUSHED_TELEMETRY["updated_at"]) <= 15.0:
        pushed = _PUSHED_TELEMETRY["data"]
        hardware_connected = True
        source = "pushed_telemetry"
        camera_info["online"] = bool(pushed.get("camera_online", True))
        camera_info["fps"] = float(pushed.get("fps") or 0.0)
        people_count = int(pushed.get("people_count") or 0)
        pzones = pushed.get("zones") or {}
        for zid in [f"Z{i}" for i in range(1, 10)]:
            pz = pzones.get(zid) or {}
            occupied = bool(pz.get("occupied", False))
            zones_out[zid].update({
                "occupied": occupied,
                "occupant_count": int(pz.get("occupant_count") or (1 if occupied else 0)),
                "light_state": _normalize_on_off(pz.get("light_state", "OFF")),
                "fan_state": _normalize_on_off(pz.get("fan_state", "OFF")),
                "fan_speed": int(pz.get("fan_speed") or 0),
                "mode": str(pz.get("mode") or "AUTO"),
                "vacancy_timer_active": bool(pz.get("vacancy_timer_active", False)),
                "vacancy_remaining_seconds": float(pz.get("vacancy_remaining_seconds") or 0.0),
            })

    ordered_list = [zones_out[f"Z{i}"] for i in range(1, 10)]
    lights_on = sum(1 for z in ordered_list if z["light_state"] == "ON")
    fans_on = sum(1 for z in ordered_list if z["fan_state"] == "ON")
    occupied_zones = sum(1 for z in ordered_list if z["occupied"])

    return {
        "success": True,
        "read_only": True,
        "hardware_connected": hardware_connected,
        "source": source,
        "camera": camera_info,
        "esp32": esp32_info,
        "summary": {
            "total_zones": 9,
            "lights_on": lights_on,
            "lights_off": 9 - lights_on,
            "fans_on": fans_on,
            "fans_off": 9 - fans_on,
            "occupied_zones": occupied_zones,
            "people_count": people_count,
        },
        "zones": ordered_list,
        "zones_map": zones_out,
        "timestamp": round(time.time(), 3),
    }


@router.post("/telemetry")
def push_zone_telemetry(
    payload: Dict[str, Any],
    x_kiosk_key: Optional[str] = Header(None, alias="X-Kiosk-Key"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    """Receives telemetry push from Smart Lab vision runner (requires Kiosk Key or Admin/Sub-Admin JWT)."""
    authorized = False
    if x_kiosk_key and x_kiosk_key == settings.KIOSK_API_KEY:
        authorized = True
    elif authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        decoded = decode_access_token(tok)
        if decoded:
            roll = decoded.get("sub") or decoded.get("roll_number")
            usr = db.query(Password).filter(Password.roll_number == str(roll or "").strip()).first()
            if usr and (usr.role or "").strip().lower() in ALLOWED_ZONE_ROLES:
                authorized = True

    if not authorized:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized telemetry source.")

    _PUSHED_TELEMETRY["data"] = payload
    _PUSHED_TELEMETRY["updated_at"] = time.time()
    return {"success": True, "message": "Zone telemetry cached."}


@router.get("/cctv-stream")
def proxy_cctv_stream(
    _admin_user: Password = Depends(_authorize_admin_or_subadmin),
):
    """
    Proxies the raw Smart Lab CCTV MJPEG stream (:5000/api/cctv/stream) for Admin & Sub-Admin browsers.
    Returns 503 cleanly if the local hardware camera server is offline.
    """
    try:
        upstream = urllib.request.urlopen("http://127.0.0.1:5000/api/cctv/stream", timeout=1.0)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Smart Lab camera stream (:5000) is offline / standby.",
        )

    content_type = upstream.headers.get("Content-Type", "multipart/x-mixed-replace; boundary=frame")

    def iter_stream():
        try:
            while True:
                chunk = upstream.read(8192)
                if not chunk:
                    break
                yield chunk
        except Exception:
            pass
        finally:
            try:
                upstream.close()
            except Exception:
                pass

    return StreamingResponse(iter_stream(), media_type=content_type)
