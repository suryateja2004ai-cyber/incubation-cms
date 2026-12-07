"""
Dynamic Serial / COM Port & Host Environment Auto-Detection Router.
Automatically discovers USB-Serial hardware (ESP32, Arduino, Fingerprint, RFID)
across any assigned COM port number (COM1, COM3, COM7, /dev/ttyUSB0, etc.).
"""

import socket
from typing import Any, Dict, List
from fastapi import APIRouter

try:
    import serial.tools.list_ports as serial_list_ports
except ImportError:
    serial_list_ports = None

from ..config import settings

router = APIRouter(prefix="/api/hardware", tags=["PC Hardware & COM Ports"])


def _classify_serial_device(desc: str, manufacturer: str, hwid: str) -> str:
    text = f"{desc} {manufacturer} {hwid}".lower()
    if any(k in text for k in ("cp210", "ch340", "ch910", "esp32", "silicon labs", "wch")):
        return "ESP32 / USB-UART Bridge"
    if any(k in text for k in ("arduino", "mega", "uno", "ch341")):
        return "Arduino Controller"
    if any(k in text for k in ("ftdi", "ft232")):
        return "FTDI Serial Adapter (Fingerprint / Sensor)"
    if any(k in text for k in ("rfid", "barcode", "scanner", "hid")):
        return "RFID / Barcode Reader"
    if "bluetooth" in text:
        return "Bluetooth Virtual COM Port"
    return "USB-Serial Device"


def scan_serial_com_ports() -> List[Dict[str, Any]]:
    if serial_list_ports is None:
        return []
    ports = []
    for p in serial_list_ports.comports():
        ports.append({
            "port": p.device,
            "name": getattr(p, "name", p.device),
            "description": p.description or "Unknown Serial Device",
            "manufacturer": p.manufacturer or "",
            "hwid": p.hwid or "",
            "vid": hex(p.vid) if p.vid is not None else None,
            "pid": hex(p.pid) if p.pid is not None else None,
            "serial_number": p.serial_number or "",
            "device_category": _classify_serial_device(
                p.description or "",
                p.manufacturer or "",
                p.hwid or "",
            ),
        })
    ports.sort(key=lambda item: item["port"])
    return ports


def get_local_lan_ips() -> List[str]:
    ips = set()
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                ips.add(ip)
    except Exception:
        pass
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                ips.add(ip)
    except Exception:
        pass
    return sorted(ips)


@router.get("/com-ports")
def list_connected_com_ports():
    """Auto-detects all connected PC COM / USB-Serial ports regardless of assigned COM number."""
    ports = scan_serial_com_ports()
    return {
        "success": True,
        "pyserial_available": serial_list_ports is not None,
        "count": len(ports),
        "ports": ports,
    }


@router.get("/environment")
def get_hardware_environment():
    """Returns host LAN IPs and HTTPS readiness for mobile phones and external PC terminals."""
    lan_ips = get_local_lan_ips()
    scheme = "https" if getattr(settings, "ENABLE_HTTPS", False) else "http"
    return {
        "success": True,
        "host": settings.HOST,
        "port": settings.PORT,
        "https_enabled": bool(getattr(settings, "ENABLE_HTTPS", False)),
        "lan_ips": lan_ips,
        "lan_urls": [f"{scheme}://{ip}:{settings.PORT}" for ip in lan_ips],
        "com_ports_count": len(scan_serial_com_ports()),
    }
