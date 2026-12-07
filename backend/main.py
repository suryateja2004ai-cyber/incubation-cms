import os
import sys
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir))

import uvicorn
from backend.app.config import settings
from backend.app.ssl_utils import ensure_local_ssl_certs

if __name__ == "__main__":
    use_https = ("--https" in sys.argv) or settings.ENABLE_HTTPS
    if use_https:
        cert_file, key_file = ensure_local_ssl_certs()
        print(f"Starting VRSEC Incubation CMS Intranet Server (HTTPS) on https://{settings.HOST}:{settings.PORT}")
        uvicorn.run(
            "backend.app.main:app",
            host=settings.HOST,
            port=settings.PORT,
            ssl_certfile=cert_file,
            ssl_keyfile=key_file,
            reload=False,
        )
    else:
        print(f"Starting VRSEC Incubation CMS Intranet Server on http://{settings.HOST}:{settings.PORT}")
        uvicorn.run(
            "backend.app.main:app",
            host=settings.HOST,
            port=settings.PORT,
            reload=False,
        )
