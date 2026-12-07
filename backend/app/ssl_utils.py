"""
Self-signed Local Intranet HTTPS Certificate Generator (for Phone Cameras on Campus Wi-Fi).
Mobile browsers block navigator.mediaDevices.getUserMedia() on non-localhost HTTP URLs;
enabling ENABLE_HTTPS=true or `python backend/main.py --https` automatically serves HTTPS
with SubjectAlternativeNames covering localhost, 127.0.0.1, and current LAN IPv4 addresses.
"""

import ipaddress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Tuple

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from .config import BASE_DIR
from .routers.hardware import get_local_lan_ips


def ensure_local_ssl_certs() -> Tuple[str, str]:
    certs_dir = BASE_DIR / "backend" / "certs"
    certs_dir.mkdir(parents=True, exist_ok=True)
    cert_path = certs_dir / "intranet_cert.pem"
    key_path = certs_dir / "intranet_key.pem"

    if cert_path.is_file() and key_path.is_file():
        return str(cert_path), str(key_path)

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COUNTRY_NAME, "IN"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "VRSEC Incubation Centre Intranet"),
        x509.NameAttribute(NameOID.COMMON_NAME, "vrsec-intranet.local"),
    ])

    san_entries = [
        x509.DNSName("localhost"),
        x509.DNSName("vrsec-intranet.local"),
        x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
    ]
    for ip_str in get_local_lan_ips():
        try:
            san_entries.append(x509.IPAddress(ipaddress.ip_address(ip_str)))
        except ValueError:
            pass

    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1825))
        .add_extension(x509.SubjectAlternativeName(san_entries), critical=False)
        .sign(key, hashes.SHA256())
    )

    with open(key_path, "wb") as kf:
        kf.write(
            key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption(),
            )
        )
    with open(cert_path, "wb") as cf:
        cf.write(cert.public_bytes(serialization.Encoding.PEM))

    return str(cert_path), str(key_path)
